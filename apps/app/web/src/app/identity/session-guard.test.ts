import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionQueryKey, type SessionDto } from "./api.ts";
import { readSession, sessionGuardTarget } from "./session-guard.ts";

const auth: SessionDto = { state: "authenticated", user: { username: "u", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }] } };
const anon: SessionDto = { state: "anonymous" };
const setup: SessionDto = { state: "setup_required", setupAllowedHere: true };

describe("sessionGuardTarget", () => {
  it("setup_required: mọi đường về /setup, /setup ở lại", () => {
    expect(sessionGuardTarget("/", "/", undefined, setup)).toEqual({ to: "/setup" });
    expect(sessionGuardTarget("/login", "/login", undefined, setup)).toEqual({ to: "/setup" });
    expect(sessionGuardTarget("/setup", "/setup", undefined, setup)).toBeNull();
  });
  it("anonymous: về /login kèm redirect; /login ở lại; /setup về /login", () => {
    expect(sessionGuardTarget("/issues/I_A", "/issues/I_A", undefined, anon)).toEqual({ to: "/login", redirect: "/issues/I_A" });
    expect(sessionGuardTarget("/login", "/login?redirect=/", "/", anon)).toBeNull();
    expect(sessionGuardTarget("/setup", "/setup", undefined, anon)).toEqual({ to: "/login", redirect: "/setup" });
  });
  it("authenticated: /login và /setup về redirect hợp lệ hoặc /", () => {
    expect(sessionGuardTarget("/login", "/login", "/issues/I_A", auth)).toEqual({ to: "/", href: "/issues/I_A" });
    expect(sessionGuardTarget("/login", "/login", "//evil.example", auth)).toEqual({ to: "/", href: "/" });
    expect(sessionGuardTarget("/setup", "/setup", "/backlog", auth)).toEqual({ to: "/", href: "/" });
    expect(sessionGuardTarget("/backlog", "/backlog", undefined, auth)).toBeNull();
  });
  it("059: /invite/* miễn guard (kể cả mustChangePassword); setup_required vẫn về /setup", () => {
    const must: SessionDto = { state: "authenticated", user: { username: "u", role: "member", mustChangePassword: true }, access: { tools: [] } };
    for (const s of [anon, auth, must]) expect(sessionGuardTarget("/invite/abc", "/invite/abc", undefined, s)).toBeNull();
    expect(sessionGuardTarget("/invite/abc", "/invite/abc", undefined, setup)).toEqual({ to: "/setup" });
    expect(sessionGuardTarget("/inbox", "/inbox", undefined, anon)).toEqual({ to: "/login", redirect: "/inbox" });
  });
  it("không đọc được phiên: cho qua", () => {
    expect(sessionGuardTarget("/", "/", undefined, null)).toBeNull();
  });
});

describe("060 sessionGuardTarget khi buộc đổi mật khẩu", () => {
  const forced: SessionDto = { ...auth, user: { username: "u", role: "admin", mustChangePassword: true } } as SessionDto;
  it("mọi đường trừ /change-password chuyển tới /change-password?redirect=<href>", () => {
    expect(sessionGuardTarget("/backlog", "/backlog?state=all", undefined, forced)).toEqual({ to: "/change-password", redirect: "/backlog?state=all" });
    expect(sessionGuardTarget("/", "/", undefined, forced)).toEqual({ to: "/change-password", redirect: "/" });
    expect(sessionGuardTarget("/change-password", "/change-password?redirect=%2F", "/", forced)).toBeNull();
  });
  it("/login và /setup giữ redirect hợp lệ của /login", () => {
    expect(sessionGuardTarget("/login", "/login?redirect=/backlog", "/backlog", forced)).toEqual({ to: "/change-password", redirect: "/backlog" });
    expect(sessionGuardTarget("/login", "/login?redirect=//evil", "//evil", forced)).toEqual({ to: "/change-password", redirect: "/" });
    expect(sessionGuardTarget("/setup", "/setup", "/backlog", forced)).toEqual({ to: "/change-password", redirect: "/" });
  });
  it("không có cờ mà vào /change-password → /", () => {
    expect(sessionGuardTarget("/change-password", "/change-password", undefined, auth)).toEqual({ to: "/", href: "/" });
  });
});

describe("readSession", () => {
  afterEach(() => vi.unstubAllGlobals());
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

  it("đã đăng nhập thì dùng cache, không gọi lại", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    client.setQueryData(sessionQueryKey, auth);
    expect(await readSession(client)).toEqual(auth);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("chưa đăng nhập thì hỏi lại server mỗi lần", async () => {
    const fetchMock = vi.fn(() => json(anon));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    client.setQueryData(sessionQueryKey, auth);
    client.setQueryData(sessionQueryKey, anon);
    expect(await readSession(client)).toEqual(anon);
    expect(await readSession(client)).toEqual(anon);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("lỗi mạng: null", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
    expect(await readSession(new QueryClient())).toBeNull();
  });
});
