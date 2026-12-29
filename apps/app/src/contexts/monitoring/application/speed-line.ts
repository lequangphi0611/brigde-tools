/** Dòng `[speed]` (222): ghi số đo hỏng. Chỉ mã SQLite và số đếm. */
export const speedFailedLine = (sqliteCode: number | undefined): string => `[speed] FAIL sqlite=${sqliteCode ?? "none"}`;
/** Bộ nhớ chờ ghi đã đầy nên phải bỏ bớt `n` lần đo. */
export const speedDroppedLine = (n: number): string => `[speed] DROPPED count=${n}`;
