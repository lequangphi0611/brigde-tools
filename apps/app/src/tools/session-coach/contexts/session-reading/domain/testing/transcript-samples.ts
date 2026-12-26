/**
 * Dòng transcript mẫu (200), dựng theo quan sát một phiên bản 2.1.358 và tên trường trong vision mục 6. Đây là đồ tự dựng: test xanh
 * không chứng minh đọc đúng transcript thật, việc đó do `session-scan` trên máy thật trả lời.
 */
type Json = Record<string, unknown>;
let serial = 0;

const base = (o: Json): Json => {
  serial++;
  return { uuid: `u-${serial}`, timestamp: "2026-12-20T03:00:00.000Z", sessionId: "s-1", cwd: "/w/app", version: "2.1.358", entrypoint: "cli", isSidechain: false, ...o };
};

export const prompt = (text: string, o: Json = {}): string => JSON.stringify(base({ type: "user", message: { role: "user", content: text }, ...o }));
export const typedPrompt = (text: string, o: Json = {}): string => prompt(text, { origin: { kind: "human" }, ...o });
export const toolUse = (id: string, name: string, input: Json, o: Json = {}): string =>
  JSON.stringify(base({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "ok" }, { type: "tool_use", id, name, input }] }, ...o }));
export const toolResult = (id: string, text: string, isError = false, o: Json = {}): string =>
  JSON.stringify(base({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: text, ...(isError ? { is_error: true } : {}) }] }, ...o }));
export const metadata = (type: string, o: Json = {}): string => JSON.stringify({ type, ...o });
export const jsonl = (...lines: string[]): string => lines.map((l) => `${l}\n`).join("");
