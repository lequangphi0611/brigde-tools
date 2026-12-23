import { afterEach, describe, expect, it } from "vitest";
import { addVnDays, parseVnDate, VN_UTC_OFFSET_MINUTES, vnDateOf, vnDaysBetween, vnDayBounds, vnTimeOf, type VnDate } from "./vn-date.ts";

const d = (raw: string): VnDate => {
  const p = parseVnDate(raw);
  if (p === null) throw new Error(raw);
  return p;
};

/** Múi giờ tiến trình khác nhau (AC-14): kết quả không được đổi theo `TZ`. */
const ZONES = ["UTC", "America/Los_Angeles", "Asia/Ho_Chi_Minh", "Asia/Tokyo", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});
function inEveryZone(check: () => void) {
  for (const zone of ZONES) {
    process.env["TZ"] = zone;
    check();
  }
}

describe("parseVnDate (090 D-1, AC-14)", () => {
  it.each(["2000-01-01", "2026-12-11", "2028-02-29", "2026-12-31", "9999-12-31"])("nhận %s", (raw) => {
    expect(parseVnDate(raw)).toBe(raw);
  });

  it.each(["2026-02-30", "2026-13-01", "2026-00-10", "2026-12-00", "2026-04-31", "2026-1-5", "", " 2026-12-11", "2026-12-11 ", "2026-12-11T00:00", "1999-12-31", "2027-02-29", "hom-nay", "２０２６-12-11"])(
    "từ chối %j",
    (raw) => {
      expect(parseVnDate(raw)).toBeNull();
    },
  );
});

describe("vnDateOf, vnTimeOf, vnDayBounds (090 D-1, AC-14), không phụ thuộc TZ của tiến trình", () => {
  it("giờ VN cố định UTC+7", () => {
    expect(VN_UTC_OFFSET_MINUTES).toBe(420);
  });

  it("ranh giới nửa đêm VN = 17:00Z", () => {
    inEveryZone(() => {
      expect(vnDateOf(new Date("2026-12-10T16:59:59.999Z"))).toBe("2026-12-10");
      expect(vnDateOf(new Date("2026-12-10T17:00:00Z"))).toBe("2026-12-11");
      expect(vnDateOf(new Date("2026-12-10T17:30:00Z"))).toBe("2026-12-11");
      expect(vnDateOf(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
      expect(vnDateOf(new Date("2028-02-28T17:00:00Z"))).toBe("2028-02-29");
    });
  });

  it("vnTimeOf cho HH:mm giờ VN", () => {
    inEveryZone(() => {
      expect(vnTimeOf(new Date("2026-12-11T03:00:00Z"))).toBe("10:00");
      expect(vnTimeOf(new Date("2026-12-10T17:15:00Z"))).toBe("00:15");
      expect(vnTimeOf(new Date("2026-12-11T16:59:59.999Z"))).toBe("23:59");
      expect(vnTimeOf(new Date("2026-12-11T04:15:30Z"))).toBe("11:15");
    });
  });

  it("vnDayBounds(2026-12-11) = [2026-12-10T17:00Z, 2026-12-11T17:00Z)", () => {
    inEveryZone(() => {
      const b = vnDayBounds(d("2026-12-11"));
      expect([b.start.toISOString(), b.end.toISOString()]).toEqual(["2026-12-10T17:00:00.000Z", "2026-12-11T17:00:00.000Z"]);
      const y2k = vnDayBounds(d("2000-01-01"));
      expect(y2k.start.toISOString()).toBe("1999-12-31T17:00:00.000Z");
    });
  });
});

describe("addVnDays, vnDaysBetween (090 D-1, AC-14)", () => {
  it("qua cuối tháng, cuối năm, 29/02", () => {
    inEveryZone(() => {
      expect(addVnDays(d("2026-11-30"), 1)).toBe("2026-12-01");
      expect(addVnDays(d("2026-12-31"), 1)).toBe("2027-01-01");
      expect(addVnDays(d("2027-01-01"), -1)).toBe("2026-12-31");
      expect(addVnDays(d("2028-02-28"), 1)).toBe("2028-02-29");
      expect(addVnDays(d("2028-03-01"), -1)).toBe("2028-02-29");
      expect(addVnDays(d("2027-03-01"), -1)).toBe("2027-02-28");
      expect(addVnDays(d("2026-12-11"), 0)).toBe("2026-12-11");
      expect(addVnDays(d("2026-12-11"), -31)).toBe("2026-11-10");
      expect(addVnDays(d("2000-01-01"), -1)).toBe("1999-12-31");
    });
  });

  it("vnDaysBetween", () => {
    expect(vnDaysBetween(d("2026-12-01"), d("2026-12-11"))).toBe(10);
    expect(vnDaysBetween(d("2028-02-01"), d("2028-03-01"))).toBe(29);
    expect(vnDaysBetween(d("2026-12-11"), d("2026-12-10"))).toBe(-1);
  });
});
