/** Dòng `[errors]` (221): ghi lỗi hỏng. Chỉ mã SQLite và số đếm, không người, không tool, không mã lỗi. */
export const errorsFailedLine = (sqliteCode: number | undefined): string => `[errors] FAIL sqlite=${sqliteCode ?? "none"}`;
/** Bộ nhớ chờ ghi đã đầy nên phải bỏ bớt `n` lỗi. */
export const errorsDroppedLine = (n: number): string => `[errors] DROPPED count=${n}`;
