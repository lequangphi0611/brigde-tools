/**
 * `fetch` giả của gateway Messages API cho test của `translate-parity` (070): không mạng, không AI thật.
 * Ghi lại mọi request (URL, method, header, body đã parse) và trả lời theo `respond`; mặc định là bản dịch đúng
 * "[vi] " + nội dung từng `<segment>` của stdin dịch, bọc trong một `Message` 200.
 */

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface SentRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: { model?: string; system?: string; output_config?: unknown; messages?: Array<{ content: string }>; [k: string]: unknown };
}

export interface ResponderContext {
  /** Thứ tự request (từ 1). */
  readonly n: number;
  readonly sent: SentRequest;
  /** Stdin dịch (`messages[0].content`). */
  readonly content: string;
  /** Lần gọi structured (`output_config`) hay lần lùi JSON qua prompt. */
  readonly mode: "output_config" | "prompt";
}

/** Các đoạn `<segment id="sK">…</segment>` của stdin dịch, theo thứ tự. */
export function segmentsOf(content: string): Array<{ id: string; text: string }> {
  return [...content.matchAll(/<segment id="([^"]+)">([\s\S]*?)<\/segment>/g)].map((m) => ({ id: m[1]!, text: m[2]! }));
}

export const jsonResponse = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** `Message` 200 với một khối text. */
export function messageResponse(text: string, extra: Record<string, unknown> = {}): Response {
  return jsonResponse(200, {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "corp/fast-reported",
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
    ...extra,
  });
}

/** JSON dịch "[vi] " + nội dung từng đoạn của stdin. */
export function echoTranslationJson(content: string): string {
  return JSON.stringify({ segments: segmentsOf(content).map((s) => ({ id: s.id, translation: `[vi] ${s.text}` })) });
}

export function fakeMessagesFetch(respond: (ctx: ResponderContext) => Response | Promise<Response> = (ctx) => messageResponse(echoTranslationJson(ctx.content))) {
  const sent: SentRequest[] = [];
  const fetch: FetchLike = async (input, init) => {
    const s: SentRequest = {
      url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? "{}")) as SentRequest["body"],
    };
    sent.push(s);
    const content = s.body.messages?.[0]?.content ?? "";
    return respond({ n: sent.length, sent: s, content, mode: s.body.output_config !== undefined ? "output_config" : "prompt" });
  };
  return { sent, fetch };
}
