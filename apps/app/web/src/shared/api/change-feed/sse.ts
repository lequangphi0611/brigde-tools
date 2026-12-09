/** Bộ đọc SSE tối thiểu: nhận từng đoạn chữ của luồng, gọi `onEvent` mỗi message đủ (dòng trống). Comment (`:`) bị bỏ. */
export interface SseEvent {
  readonly event: string;
  readonly data: string;
}

export function createSseParser(onEvent: (e: SseEvent) => void): { push: (chunk: string) => void } {
  let buffer = "";
  let event = "";
  let data: string[] = [];
  const line = (l: string): void => {
    if (l === "") {
      if (data.length > 0) onEvent({ event: event || "message", data: data.join("\n") });
      event = "";
      data = [];
      return;
    }
    if (l.startsWith(":")) return;
    const i = l.indexOf(":");
    const field = i === -1 ? l : l.slice(0, i);
    let value = i === -1 ? "" : l.slice(i + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  };
  return {
    push(chunk) {
      buffer += chunk;
      let m: RegExpExecArray | null;
      const re = /\r\n|\n|\r/;
      while ((m = re.exec(buffer)) !== null) {
        // `\r` cuối buffer có thể là nửa của `\r\n`: chờ thêm.
        if (m[0] === "\r" && m.index === buffer.length - 1) break;
        line(buffer.slice(0, m.index));
        buffer = buffer.slice(m.index + m[0].length);
      }
    },
  };
}

/** Chủ đề trong một message `change` (`{"topics":[...]}`); sai dạng → []. */
export function parseChangeTopics(data: string): string[] {
  try {
    const json: unknown = JSON.parse(data);
    const topics = (json as { topics?: unknown } | null)?.topics;
    return Array.isArray(topics) ? topics.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}
