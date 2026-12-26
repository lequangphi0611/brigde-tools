import { describe, expect, it, vi } from "vitest";
import { mayLeave, registerLeaveQuestion } from "./leave-question.ts";

describe("hỏi trước khi rời không qua router (192 AC-11)", () => {
  it("không trang nào đăng ký thì được rời", async () => {
    await expect(mayLeave()).resolves.toBe(true);
  });

  it("trả lời của trang quyết định; gỡ đăng ký thì thôi hỏi", async () => {
    const question = vi.fn(async () => false);
    const off = registerLeaveQuestion(question);
    await expect(mayLeave()).resolves.toBe(false);
    off();
    await expect(mayLeave()).resolves.toBe(true);
    expect(question).toHaveBeenCalledTimes(1);
  });

  it("nhiều nơi còn thay đổi: hỏi lần lượt, một nơi chọn ở lại thì dừng", async () => {
    const asked: string[] = [];
    const ask = (name: string, leave: boolean) => registerLeaveQuestion(async () => (asked.push(name), leave));
    const offs = [ask("sau", true), ask("chặn", false), ask("đầu", true)];
    await expect(mayLeave()).resolves.toBe(false);
    expect(asked).toEqual(["đầu", "chặn"]);
    offs.forEach((off) => off());
  });

  it("gỡ hai lần không gỡ nhầm đăng ký khác", async () => {
    const stay = async () => false;
    const first = registerLeaveQuestion(stay);
    const second = registerLeaveQuestion(stay);
    first();
    first();
    await expect(mayLeave()).resolves.toBe(false);
    second();
  });
});
