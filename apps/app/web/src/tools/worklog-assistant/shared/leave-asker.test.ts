import { describe, expect, it } from "vitest";
import { createLeaveAsker } from "./leave-asker.ts";

describe("192 AC-11 câu hỏi rời trang cho đăng xuất", () => {
  it("hỏi thì mở hộp; trả lời thì đóng hộp và trả đúng lựa chọn", async () => {
    const open: boolean[] = [];
    const asker = createLeaveAsker((v) => open.push(v));
    const answer = asker.ask();
    asker.reply(false);
    await expect(answer).resolves.toBe(false);
    expect(open).toEqual([true, false]);
    const again = asker.ask();
    asker.reply(true);
    await expect(again).resolves.toBe(true);
  });

  it("đang hỏi mà bị hỏi nữa thì dùng chung một câu trả lời, không mở hai hộp", async () => {
    const open: boolean[] = [];
    const asker = createLeaveAsker((v) => open.push(v));
    const first = asker.ask();
    const second = asker.ask();
    expect(second).toBe(first);
    expect(open).toEqual([true]);
    asker.reply(true);
    await expect(second).resolves.toBe(true);
  });

  it("trang gỡ lúc hộp đang mở thì trả false; chưa hỏi mà gỡ thì không làm gì", async () => {
    const open: boolean[] = [];
    const asker = createLeaveAsker((v) => open.push(v));
    asker.reply(false);
    expect(open).toEqual([]);
    const answer = asker.ask();
    asker.reply(false);
    await expect(answer).resolves.toBe(false);
  });
});
