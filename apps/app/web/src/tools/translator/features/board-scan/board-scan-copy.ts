/** Copy của việc tạm dừng, quét lại một board (018), nguyên văn mục UI của spec. Dùng ở trang Project và trang Dữ liệu. */
export const scanCopy = {
  pause: "Tạm dừng quét",
  resume: "Quét lại",
  cancel: "Huỷ",
  pauseLabel: (name: string): string => `Tạm dừng quét board ${name}`,
  resumeLabel: (name: string): string => `Quét lại board ${name}`,
  pauseTitle: (name: string): string => `Tạm dừng quét board ${name}?`,
  pauseLines: [
    "App thôi lấy nội dung mới từ GitHub và thôi tự dịch board này.",
    "Ai đang có quyền vẫn đọc được, nhưng nội dung dừng ở lúc này.",
    "Bản dịch đang chờ được giữ lại, chưa dịch.",
  ],
  pauseFooter: "Quét lại lúc nào cũng được.",
  pausing: "Đang tạm dừng…",
  pauseError: "Không tạm dừng được, app vẫn đang quét board này. Hãy thử lại.",
  pauseErrorCatchingUp: "Không tạm dừng được. Hãy thử lại.",
  resumeTitle: (name: string): string => `Quét lại board ${name}?`,
  resumeLines: (since: string): readonly string[] => [
    `App lấy mọi thay đổi từ ${since} tới giờ và dịch bù các issue đang mở.`,
    "Dừng càng lâu thì càng nhiều lượt dịch. App không biết trước là bao nhiêu.",
    "Phần dịch bù không gửi thông báo cho ai. Thay đổi sau đó lại báo như thường.",
  ],
  resuming: "Đang bật…",
  resumeError: "Không bật quét lại được, board vẫn đang tạm dừng. Hãy thử lại.",
  notFound: "Board này không còn trong app. Hãy tải lại trang.",
  pausedDone: (name: string): string => `Đã tạm dừng quét board ${name}.`,
  resumedDone: (name: string): string => `Đã bật quét lại board ${name}. App đang chờ lượt quét tới.`,
  caughtUp: (names: readonly string[]): string =>
    `App đã quét lại ${names.length === 1 ? `board ${names[0]}` : `${names.length} board: ${names.join(", ")}`}. Bản dịch bù sẽ về dần.`,
  /** "từ 14:20 ngày 12/09, quan-tri bấm" (trang Dữ liệu) hay "từ 12/09 14:20, quan-tri bấm" (trang Project); tài khoản không còn thì bỏ vế sau. */
  since: (time: string, pausedBy: string | null): string => (pausedBy === null ? `từ ${time}` : `từ ${time}, ${pausedBy} bấm`),
  /** Câu lúc chờ quét lại = `before` + link "trang Tình trạng" (`/status`) + `after`. */
  statusLink: "trang Tình trạng",
  catchingUpData: { before: "Thường mất vài phút. Lâu hơn thì xem ", after: ": có thể GitHub đang lỗi." },
  catchingUpProject: { before: "Lâu quá vài phút thì xem ", after: "." },
} as const;
