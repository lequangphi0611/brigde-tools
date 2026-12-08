import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { selectErrorCopy } from "./use-select-viewing-project.ts";
import { applyProjectLink, putViewingProject, refreshViewingProjectData } from "./viewing-project.ts";

const respond = (status: number) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status }));
afterEach(() => vi.restoreAllMocks());

describe("putViewingProject", () => {
  it("gửi PUT JSON {project} và phân loại kết quả", async () => {
    const spy = respond(200);
    expect(await putViewingProject(2)).toBe("ok");
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe("/api/viewing-project");
    expect(init).toMatchObject({ method: "PUT", body: '{"project":2}' });
    respond(404);
    expect(await putViewingProject(9)).toBe("not_found");
    respond(500);
    expect(await putViewingProject(1)).toBe("error");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("net"));
    expect(await putViewingProject(1)).toBe("error");
  });
});

describe("applyProjectLink", () => {
  it("200 và lỗi khác → switched (fail open); 404 → not_found; đổi được thì bỏ cache danh sách", async () => {
    const client = new QueryClient();
    client.setQueryData(["translator", "issue-list", "open", null, ""], { x: 1 });
    respond(404);
    expect(await applyProjectLink(client, 9)).toBe("not_found");
    expect(client.getQueryData(["translator", "issue-list", "open", null, ""])).toBeDefined();
    respond(200);
    expect(await applyProjectLink(client, 2)).toBe("switched");
    expect(client.getQueryData(["translator", "issue-list", "open", null, ""])).toBeUndefined();
    respond(503);
    expect(await applyProjectLink(client, 2)).toBe("switched");
  });
});

describe("refreshViewingProjectData", () => {
  it("bỏ cache của query không active (màn kia), query active chỉ bị invalidate", async () => {
    const client = new QueryClient();
    client.setQueryData(["translator", "issue-list", "open", null, ""], { x: 1 });
    client.setQueryData(["translator", "backlog", "open", null, ""], { x: 2 });
    await refreshViewingProjectData(client);
    expect(client.getQueryData(["translator", "issue-list", "open", null, ""])).toBeUndefined();
    expect(client.getQueryData(["translator", "backlog", "open", null, ""])).toBeUndefined();
  });
});

describe("selectErrorCopy", () => {
  it("copy theo AC-13", () => {
    expect(selectErrorCopy("not_found")).toContain("Không đổi được project");
    expect(selectErrorCopy("error")).toContain("Không đổi được project");
  });
});
