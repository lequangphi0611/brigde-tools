import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const reconnectChangeFeed = vi.fn();
vi.mock("../../shared/api/change-feed/index.ts", () => ({ reconnectChangeFeed }));

const { sessionQueryKey, setAnonymous } = await import("./api.ts");

describe("setAnonymous (D-7)", () => {
  it("đặt phiên anonymous và nối lại luồng đẩy (đăng xuất ở UserBlock/ChangePasswordPage dùng hàm này)", () => {
    const client = new QueryClient();
    setAnonymous(client);
    expect(client.getQueryData(sessionQueryKey)).toEqual({ state: "anonymous" });
    expect(reconnectChangeFeed).toHaveBeenCalledTimes(1);
  });
});
