import { beforeEach, describe, expect, it } from "vitest";
import { forgetVisits, recallVisit, rememberVisit, setVisitOwner, setVisitScope, registerLeaveState, visitState } from "./nav-memory.ts";

const visit = { href: "/backlog?status=Todo", y: 320, state: {} };

describe("địa chỉ nhớ của mục menu (192 AC-6)", () => {
  beforeEach(() => {
    forgetVisits();
    setVisitOwner("mai");
  });

  it("nhớ và đọc lại theo mục", () => {
    rememberVisit("translator", "nav-backlog", visit);
    expect(recallVisit("nav-backlog")).toEqual(visit);
    expect(recallVisit("nav-inbox")).toBeUndefined();
  });

  it("đăng xuất thì quên, và không nhớ gì tới khi có người đăng nhập", () => {
    rememberVisit("translator", "nav-backlog", visit);
    forgetVisits();
    expect(recallVisit("nav-backlog")).toBeUndefined();
    rememberVisit("translator", "nav-backlog", visit);
    expect(recallVisit("nav-backlog")).toBeUndefined();
  });

  it("người khác đăng nhập thì quên; cùng người thì giữ", () => {
    rememberVisit("translator", "nav-backlog", visit);
    setVisitOwner("mai");
    expect(recallVisit("nav-backlog")).toEqual(visit);
    setVisitOwner("lan");
    expect(recallVisit("nav-backlog")).toBeUndefined();
  });

  it("đổi project đang xem thì quên các mục của tool đó, giữ tool khác", () => {
    setVisitScope("translator", "org:acme/1");
    rememberVisit("translator", "nav-backlog", visit);
    rememberVisit("todo", "nav-todo-board", { href: "/todo", y: 0, state: {} });
    setVisitScope("translator", "org:acme/1");
    expect(recallVisit("nav-backlog")).toEqual(visit);
    setVisitScope("translator", "org:acme/2");
    expect(recallVisit("nav-backlog")).toBeUndefined();
    expect(recallVisit("nav-todo-board")).toBeDefined();
  });

  it("lần đầu biết project thì không quên gì", () => {
    rememberVisit("translator", "nav-backlog", visit);
    setVisitScope("translator", "org:acme/1");
    expect(recallVisit("nav-backlog")).toEqual(visit);
  });
});

describe("state đi theo địa chỉ được nhớ", () => {
  it("giữ state của app; bỏ khoá nội bộ router và dấu của panel", () => {
    const entry = { key: "a", __TSR_key: "a", __TSR_index: 3, __tempKey: "t", issuePanel: true, issuePanelFrom: {}, issuePanelDepth: 1, navFrom: "/backlog" };
    expect(visitState(entry)).toEqual({ navFrom: "/backlog" });
    expect(visitState(undefined)).toEqual({});
  });

  it("phần trang đang mở khai thêm đè state của mục; gỡ rồi thì thôi", () => {
    const off = registerLeaveState(() => ({ keptUnread: false }));
    expect(visitState({ keptUnread: true })).toEqual({ keptUnread: false });
    off();
    expect(visitState({ keptUnread: true })).toEqual({ keptUnread: true });
  });
});
