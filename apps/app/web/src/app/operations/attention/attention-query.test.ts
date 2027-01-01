import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attentionCountQuery, attentionCountQueryKey } from "./count-query.ts";
import { attentionPageQuery } from "./page-query.ts";

const json = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const page = { today: "2026-12-30", checkedAt: "2026-12-30T10:20:00.000Z", count: 2, severe: 0, items: [] };

afterEach(() => {
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});

describe("227 số ở menu và trang", () => {
  it("lần đếm đang bay không ghi đè số của trang", async () => {
    let answer!: (res: Response) => void;
    vi.stubGlobal("fetch", (url: string) => (url.endsWith("/count") ? new Promise<Response>((resolve) => (answer = resolve)) : Promise.resolve(json(page))));
    const client = new QueryClient();
    const pending = client.fetchQuery(attentionCountQuery(true)).catch(() => undefined);
    await client.fetchQuery(attentionPageQuery(client));
    answer(json({ count: 9, severe: 4 }));
    await pending;
    await settle();
    expect(client.getQueryData(attentionCountQueryKey)).toEqual({ count: 2, severe: 0 });
  });

  it("rời trang thì hỏi số ngay, dù vừa được trang đặt", async () => {
    const fetch = vi.fn(() => Promise.resolve(json({ count: 1, severe: 0 })));
    vi.stubGlobal("fetch", fetch);
    const client = new QueryClient();
    client.setQueryData(attentionCountQueryKey, { count: 2, severe: 0 });
    const observer = new QueryObserver(client, attentionCountQuery(false));
    const unsubscribe = observer.subscribe(() => {});
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    observer.setOptions(attentionCountQuery(true));
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    unsubscribe();
    client.clear();
  });

  it("trình duyệt báo mất mạng vẫn hỏi số: app có thể chạy ngay trên máy này", async () => {
    const fetch = vi.fn(() => Promise.resolve(json({ count: 1, severe: 1 })));
    vi.stubGlobal("fetch", fetch);
    onlineManager.setOnline(false);
    const client = new QueryClient();
    const unsubscribe = new QueryObserver(client, attentionCountQuery(true)).subscribe(() => {});
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    unsubscribe();
    client.clear();
  });
});
