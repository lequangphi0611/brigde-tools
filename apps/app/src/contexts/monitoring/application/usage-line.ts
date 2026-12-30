/** Dòng `[usage]` (220): ghi lượt dùng hỏng. Chỉ mã SQLite, không người, không tool. */
export const usageFailedLine = (sqliteCode: number | undefined): string => `[usage] FAIL sqlite=${sqliteCode ?? "none"}`;
