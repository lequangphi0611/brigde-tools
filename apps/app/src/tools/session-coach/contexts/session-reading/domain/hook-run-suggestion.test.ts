import { expect, it } from "vitest";
import { suggestHookRuns } from "./hook-run-suggestion.ts";

const times = (n: number, ...lines: string[]): string[][] => Array.from({ length: n }, () => lines);

it("câu có lúc xanh lúc đỏ thành gợi ý, kèm đúng từ đã thấy (211 AC-9)", () => {
  const s = suggestHookRuns([...times(5, "[chạy hộ] make x: đạt", "output"), ...times(2, "[chạy hộ] make x: hỏng"), ...times(1, "[chạy hộ] đang chờ")]);
  expect(s).toEqual([{ rule: { marker: "[chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }, passed: 5, failed: 2, unclear: 1 }]);
});

it("tiếng Nhật, không có ngoặc, câu đánh dấu ở dòng hai", () => {
  expect(suggestHookRuns(times(3, "", "代行実行: 成功しました"))[0]?.rule).toEqual({ marker: "代行実行:", passed: ["成功"], failed: [] });
});

it("hook chặn thật, câu hiếm, hay phần lớn không rõ thì không gợi ý", () => {
  expect(suggestHookRuns(times(9, "[luật] error: không được push"))).toEqual([]);
  expect(suggestHookRuns(times(2, "[chạy hộ] đạt"))).toEqual([]);
  expect(suggestHookRuns([...times(1, "[ghi chú] ok"), ...times(5, "[ghi chú] xem lại")])).toEqual([]);
  expect(suggestHookRuns([])).toEqual([]);
});

it("'không đạt' là hỏng dù có chữ 'đạt'; 'ok' trong 'token-check' không tính", () => {
  const s = suggestHookRuns([...times(3, "[hook] không đạt"), ...times(3, "[hook] đạt"), ...times(1, "[hook] token-check")]);
  expect(s[0]).toMatchObject({ passed: 3, failed: 3, unclear: 1 });
});
