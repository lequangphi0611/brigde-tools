import { describe, expect, it } from "vitest";
import { quoteStatesDate } from "./day-words.ts";
import type { VnDate } from "./vn-date.ts";

const SENT = "2026-12-29" as VnDate; // thứ Ba
const states = (text: string, quote: string, date: string, relativeIsClear = true) => quoteStatesDate(quote, date as VnDate, [{ text, relativeIsClear }], SENT);

describe("quoteStatesDate (202 D-1, AC-4, AC-14)", () => {
  it.each([
    ["hôm nay sửa form", "hôm nay", "2026-12-29"],
    ["Sáng nay sửa form", "sáng nay", "2026-12-29"],
    ["hnay họp 1h", "hnay", "2026-12-29"],
    ["sửa form 2h HÔM  QUA", "hôm qua", "2026-12-28"],
    ["hôm qua sửa form", "“hôm qua”,", "2026-12-28"],
    ["hom qua sua form", "hôm qua", "2026-12-28"],
    ["hôm qua họp".normalize("NFD"), "hôm qua", "2026-12-28"],
    ["chiều hôm qua họp", "chiều hôm qua", "2026-12-28"],
    ["đêm qua deploy", "đêm qua", "2026-12-28"],
    ["thứ Hai họp", "thứ Hai", "2026-12-28"],
    ["thu tu hop", "thứ tư", "2026-12-23"],
    ["thứ bẩy trực", "thứ bẩy", "2026-12-26"],
    ["T6 họp", "T6", "2026-12-25"],
    ["thứ 6 tuần trước họp", "thứ 6 tuần trước", "2026-12-18"],
    ["chủ nhật trực", "chủ nhật", "2026-12-27"],
    ["CN trực", "CN", "2026-12-27"],
    ["28/12: họp", "28/12", "2026-12-28"],
    ["ngày 28/12 họp", "28/12", "2026-12-28"],
    ["ngày 28 họp", "ngày 28", "2026-12-28"],
    ["28 tháng 12 họp", "28 tháng 12", "2026-12-28"],
    ["thứ 6 25/12 họp", "thứ 6 25/12", "2026-12-25"],
    ["thứ sáu 25/12 họp", "25/12", "2026-12-25"],
    ["bù cho 28/12/2025", "28/12", "2025-12-28"],
    ["5-1-26 họp", "5-1-26", "2026-01-05"],
    ["hôm qua làm A và hôm nay làm B", "hôm nay", "2026-12-29"],
    ["họp SM-28 hôm qua", "hôm qua", "2026-12-28"],
  ])("%j, trích %j → rõ %s", (text, quote, date) => expect(states(text, quote, date)).toBe(true));

  it.each([
    // chữ không có trong tin, không chỉ ngày, chỉ có buổi
    ["sửa form 1h", "hôm qua", "2026-12-28"],
    ["sáng sửa form, chiều họp", "sáng", "2026-12-29"],
    ["sáng sửa form, chiều họp", "chiều", "2026-12-29"],
    ["sửa form SM-28", "28", "2026-12-28"],
    ["đúng rồi", "đúng rồi", "2026-12-29"],
    ["hôm trước họp", "hôm trước", "2026-12-28"],
    ["", "", "2026-12-29"],
    ["...", "...", "2026-12-29"],
    // AI đổi ra sai ngày, sai tháng, sai năm, quá xa
    ["hôm qua họp", "hôm qua", "2026-12-29"],
    ["thứ 6 họp", "thứ 6", "2026-12-24"],
    ["thứ 6 họp", "thứ 6", "2026-12-04"],
    ["28/12 họp", "28/12", "2026-11-28"],
    ["28/12/2026 họp", "28/12/2026", "2025-12-28"],
    ["bù cho 28/12/2025", "28/12", "2026-12-28"],
    ["30/12 họp", "30/12", "2025-12-30"],
    ["ngày 30 họp", "ngày 30", "2026-10-30"],
    ["ngày 28 tháng trước họp", "ngày 28", "2026-12-28"],
    ["ngày 28/11 họp", "ngày 28", "2026-12-28"],
    ["thứ 6 25/12 họp", "thứ 6 25/12", "2026-12-18"],
    // một việc trải nhiều ngày, kể cả khi AI trích thiếu
    ["mấy hôm nay sửa form 8h", "mấy hôm nay", "2026-12-29"],
    ["mấy hôm nay sửa form 8h", "hôm nay", "2026-12-29"],
    ["2 hôm nay sửa form", "hôm nay", "2026-12-29"],
    ["hai bữa nay sửa form", "bữa nay", "2026-12-29"],
    ["từ đầu tuần tới nay sửa form", "tới nay", "2026-12-29"],
    ["từ hôm qua đến giờ sửa form", "hôm qua", "2026-12-28"],
    ["hôm qua đến giờ sửa form", "hôm qua", "2026-12-28"],
    ["từ thứ 2 đến giờ", "thứ 2", "2026-12-28"],
    ["hôm qua và hôm nay sửa form 8h", "hôm qua", "2026-12-28"],
    ["hôm qua và hôm nay sửa form 8h", "hôm nay", "2026-12-29"],
    ["thứ 2, thứ 3 sửa form", "thứ 3", "2026-12-29"],
    ["T2-T3 sửa form", "T3", "2026-12-29"],
    ["sau 28/12 mới sửa", "28/12", "2026-12-28"],
    ["28-29/12 sửa form", "29/12", "2026-12-29"],
    ["28,29/12 sửa form", "29/12", "2026-12-29"],
    ["28 và 29/12 sửa form", "29/12", "2026-12-29"],
    ["28/12 - 29/12 sửa form", "28/12", "2026-12-28"],
    // chữ thường trông giống chữ chỉ ngày
    ["sửa thứ tự cột", "thứ tự", "2026-12-23"],
    ["tôi qua phòng khách hàng", "tôi qua", "2026-12-28"],
    ["review lần thứ hai", "thứ hai", "2026-12-28"],
    ["thử 2 cách", "thử 2", "2026-12-28"],
    ["mỗi ngày 2 tiếng", "ngày 2", "2026-12-02"],
    ["mất 28.12 giờ", "28.12", "2026-12-28"],
  ])("%j, trích %j → không rõ %s", (text, quote, date) => expect(states(text, quote, date)).toBe(false));

  it("AC-9: tin gửi trước 04:00: hôm nay, hôm qua chưa đủ rõ; thứ và ngày tháng vẫn rõ", () => {
    expect([states("hôm nay họp", "hôm nay", "2026-12-29", false), states("tối qua họp", "tối qua", "2026-12-28", false), states("thứ Hai họp", "thứ Hai", "2026-12-28", false), states("28/12 họp", "28/12", "2026-12-28", false)]).toEqual([false, false, true, true]);
  });

  it("tìm trong mọi tin được làm chứng; trích quá dài thì không tính", () => {
    const texts = [{ text: "hôm qua họp", relativeIsClear: true }, { text: "1h", relativeIsClear: true }];
    expect(quoteStatesDate("hôm qua", "2026-12-28" as VnDate, texts, SENT)).toBe(true);
    const long = `hôm qua ${"họp ".repeat(40)}`;
    expect(states(long, long, "2026-12-28")).toBe(false);
  });
});
