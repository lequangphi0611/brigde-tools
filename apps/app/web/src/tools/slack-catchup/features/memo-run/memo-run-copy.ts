import { resultCopy } from "../../shared/memo-result.ts";

/** Copy của khung memo, câu báo AI, hộp xác nhận, hộp huỷ (mục "UI (176f)"). Câu theo `status`/`reason`/`read` ở `shared/memo-labels.ts`. */
export const memoCopy = {
  title: "Memo gần nhất",
  started: (time: string, date: string) => `Bắt đầu lúc ${time} ngày ${date} (giờ Việt Nam)`,
  expand: "Xem chi tiết",
  collapse: "Thu gọn",
  cancel: "Huỷ memo",
  rerun: "Chạy lại",
  errorTitle: "Không xem được memo gần nhất",
  errorBody: "Bạn vẫn chọn channel được. Thử lại; vẫn lỗi thì báo admin.",
  retry: "Thử lại",
  rerunBlocked: {
    channels_loading: "Chờ tải xong danh sách channel.",
    channels_error: "Cần tải được danh sách channel trước.",
    ai: "Xử lý phần AI ở trên trước.",
  },
  rerunImpossible: "Mọi channel của memo này thuộc workspace đã bị gỡ nên không chạy lại được. Chọn channel khác để tạo memo mới.",
  read: "Đọc memo",

  step: { reading: "Bước 1/3: Đọc Slack", summarizing: "Bước 2/3: Tóm tin bằng AI", merging: "Bước 3/3: Ghép thành memo" },
  reading: (channel: string, workspace: string, nth: number, total: number) => `Đang đọc ${channel} · ${workspace}, channel thứ ${nth} trên ${total}.`,
  summarizing: (done: number, total: number) => `Đã tóm ${done} trên ${total} phần. Số phần có thể còn tăng.`,
  merging: "Đang ghép các phần đã tóm thành một memo.",
  waiting: {
    slack: "Slack đang bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì.",
    gateway: "AI đang bận và bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì.",
  },
  keepsRunning: "Đóng tab hay sang trang khác thì memo vẫn chạy. Quay lại trang này để xem kết quả.",

  ...resultCopy,
  readOk: "Đã đọc",

  usageBoth: (calls: string, input: string, output: string) => `Đã gọi AI ${calls} lần. AI báo đã dùng ${input} token vào và ${output} token ra.`,
  usageNoOutput: (calls: string, input: string) => `Đã gọi AI ${calls} lần. AI báo đã dùng ${input} token vào, không báo số token ra.`,
  usageNoInput: (calls: string, output: string) => `Đã gọi AI ${calls} lần. AI báo đã dùng ${output} token ra, không báo số token vào.`,
  usageNone: (calls: string) => `Đã gọi AI ${calls} lần. AI không báo số token.`,
  usageMayMiss: "Lần gọi bị lỗi có thể chưa có trong số này.",
  usageNoCall: "Chưa gọi AI lần nào.",
  usageUnrecorded: "Có thể đã tốn token AI mà Bridge Tools không ghi lại được.",

  cancelTitle: "Huỷ memo đang tạo?",
  cancelBody: "Phần đã làm sẽ bị bỏ. Token AI đã dùng không lấy lại được. Không huỷ thì memo cứ chạy tiếp.",
  cancelConfirm: "Huỷ memo",
  cancelling: "Đang huỷ…",
  cancelKeep: "Để memo chạy tiếp",
  cancelError: "Không huỷ được, memo vẫn đang chạy. Thử lại; vẫn lỗi thì báo admin.",
} as const;

export const confirmCopy = {
  title: { new: "Gửi tin Slack cho AI để tạo memo?", rerun: "Gửi lại tin Slack cho AI để chạy lại memo?" },
  lead: (n: number) => ({ before: `Tin trong ${n} channel dưới đây sẽ được gửi tới `, strong: "AI của công ty", after: ", ở địa chỉ mà admin đã xác nhận." }),
  rerunNote: "Bridge Tools đọc và gửi lại từ đầu, tốn thêm một lượt dùng AI.",
  replaces: "Lựa chọn đang có trên trang sẽ được thay bằng lựa chọn của memo này.",
  removed: (channels: readonly string[]) => `Bỏ ra vì workspace đã bị gỡ: ${channels.join(", ")}.`,
  channels: "Channel",
  range: "Khoảng ngày",
  callNames: "Cách gọi bạn",
  private: "Riêng tư",
  contentTitle: "Nội dung được gửi",
  content: [
    "Chữ của mọi tin và trả lời trong khoảng ngày trên.",
    "Tin mở đầu của thread cũ, nếu có người trả lời trong khoảng ngày trên (tìm lùi 30 ngày).",
    "Tên và mã Slack của người viết.",
  ],
  meWithNames: "Tên, mã Slack và cách gọi của bạn.",
  meNoNames: "Tên và mã Slack của bạn.",
  notes: "Bridge Tools không lưu tin gốc. Lần chạy này dùng key AI của bạn; bạn chưa có key thì dùng key chung của app.",
  submit: { new: "Gửi và tạo memo", rerun: "Gửi và chạy lại" },
  back: "Quay lại",
  checking: "Đang kiểm tra…",
  pending: "Đang kiểm tra lựa chọn và kết nối Slack, có thể mất tới khoảng 20 giây. Chưa đọc tin nào.",
} as const;

export const createCopy = {
  errorWorkspaceLabel: "Chưa tạo được memo",
  connection: "Kết nối Slack ở workspace này không dùng được. Mở trang Kết nối Slack, bấm “Kiểm tra lại” để xem lý do.",
  rateLimited: (seconds: number | null) => `Slack đang giới hạn số lần gọi. Chờ ${seconds === null ? "một lát" : `${seconds} giây`} rồi bấm “Tạo memo” lại.`,
  unreachable: "Bridge Tools chưa gọi được tới Slack. Thử lại sau ít phút; vẫn lỗi thì báo admin.",
  slackError: "Slack trả về lỗi. Chờ ít phút rồi bấm “Tạo memo” lại.",
  otherRunning: "Chưa tạo được: người khác đang tạo memo. Mỗi lúc chỉ chạy được một memo và Bridge Tools không xếp hàng chờ. Bấm lại sau ít phút.",
  ownPending: "Đang có một yêu cầu tạo memo khác của bạn. Đợi ít phút rồi thử lại.",
  failed: "Không tạo được memo. Lựa chọn của bạn vẫn còn; thử lại, vẫn lỗi thì báo admin.",
  connect: "Kết nối Slack",
} as const;

export const aiCopy = {
  stillCheck: "Bạn vẫn chọn channel và kiểm tra lựa chọn được.",
  links: { ai_key: "Mở Key AI", ai_settings: "Mở Cài đặt AI", slack_settings: "Mở Cài đặt Slack" },
} as const;
