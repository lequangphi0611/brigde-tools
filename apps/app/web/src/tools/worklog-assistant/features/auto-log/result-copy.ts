/**
 * Câu kết quả tự log (206 mục UI), nguyên văn. Tách khỏi `auto-log-copy.ts` vì banner nằm trong phần tải đầu của mọi trang.
 * `result`: trang ngày và dòng tự log ở bảng nháp; `banner`: banner và thông báo trình duyệt.
 */
export const resultCopy = {
  /** Theo thứ 1 (T2) … 7 (CN). */
  shortDays: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
  why: {
    below: (missing: string) => `còn thiếu ${missing}`,
    left: (lines: number) => `${lines} dòng cần xem`,
    empty: "chưa có nháp",
    missedOff: "app tắt quá 24 giờ",
    missedBusy: "nháp đổi liên tục quá 24 giờ",
    connection: "mất kết nối Jira",
    jira: "Jira không trả lời",
  },
  result: {
    logged: (late: boolean, at: string, lines: number, time: string) => `Tự log ${late ? "muộn " : ""}${at}: ${lines} dòng, ${time}`,
    uncertain: (logged: number, uncertain: number) => (logged > 0 ? `Đã tự log ${logged} dòng, ${uncertain} dòng chưa rõ` : `Tự log: ${uncertain} dòng chưa rõ đã ghi chưa`),
    check: (logged: number, check: string) => `Đã tự log ${logged} dòng, ${check}`,
    checkCount: (lines: number) => `${lines} dòng cần kiểm`,
    checkDay: "lệch ngày",
    checkAuthor: "lệch người",
    checkTickets: (list: string) => `${list} trên Jira`,
    lostConnection: (logged: number) => `Đã tự log ${logged} dòng rồi mất kết nối Jira`,
    undone: (lines: number, of: number, time: string) => `Đã hoàn tác ${lines === of ? lines : `${lines}/${of}`} dòng tự log, ${time}`,
    undoUnsure: (lines: number, of: number, unsure: number) =>
      lines > 0 ? `Đã hoàn tác ${lines}/${of} dòng tự log, ${unsure} dòng chưa rõ` : `Hoàn tác: ${unsure} dòng chưa rõ`,
    not: (why: string) => `Không tự log: ${why}`,
  },
  banner: {
    region: "Kết quả tự log",
    done: (late: boolean, what: string) => `Đã tự log ${late ? "muộn " : ""}${what}`,
    lines: (lines: number) => `${lines} dòng`,
    left: (lines: number) => `còn ${lines} dòng chưa log`,
    unsure: (lines: number) => `${lines} dòng chưa rõ`,
    onlyUnsure: (day: string, lines: number) => `Tự log ${day}: ${lines} dòng chưa rõ`,
    not: (what: string, why: string) => `Chưa tự log ${what}: ${why}`,
    empty: (missing: string) => `chưa có nháp, thiếu ${missing}`,
    days: (n: number) => `${n} ngày`,
    look: (days: number, names: string) => `Tự log ${days} ngày, cần xem ${names}`,
    view: "Xem",
    undo: "Hoàn tác",
    compose: "Soạn log",
    reconnect: "Kết nối lại",
    close: "Đóng kết quả tự log",
    remindNow: "Đến giờ log work.",
    notifyTitle: "Worklog Assistant",
  },
} as const;
