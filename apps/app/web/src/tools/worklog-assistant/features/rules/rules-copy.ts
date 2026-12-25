/** Copy trang "Bộ rule log work" và khối link trên trang Kết nối Jira (spec 093, mục UI, nguyên văn). */
export const rulesTitle = "Bộ rule log work";

export const copy = {
  title: rulesTitle,
  /** 190 B11: phần đầu đường dẫn, về trang "Kết nối Jira" (nơi có lối vào bộ rule). */
  home: {
    link: "Bộ rule log work",
    desc: "Khai báo một lần các dự án bạn làm: log kiểu A hay B, ticket log, dấu hiệu nhận diện và mẫu tham chiếu. Không cần kết nối Jira.",
  },
  neverSaved: "Chưa lưu lần nào",
  header: (version: number, at: string) => `Phiên bản ${version} · Lưu lúc ${at} (giờ VN)`,
  intro: {
    /** 191 B9: nhãn phần gập của giải nghĩa Kiểu A/B và Mẫu. */
    summary: "Kiểu A, Kiểu B và mẫu tham chiếu là gì?",
    lead: "Khai báo các dự án bạn làm để Worklog Assistant biết log work vào đâu. Mỗi lần lưu có thay đổi là một phiên bản mới của bộ rule.",
    kindA: "Kiểu A",
    kindABody: "Log trên chính ticket Jira đang làm.",
    kindB: "Kiểu B",
    kindBBody: "Làm ở chỗ khác (vd issue GHES), log vào ticket Jira cố định của dự án.",
    patterns: "Mẫu tham chiếu",
    /** Thân "Mẫu tham chiếu" tách thành đoạn chữ và ví dụ (ví dụ chữ mono). */
    patternsBefore: "Cách dự án ghi tham chiếu công việc, với chỗ trống {số} và {tên}. Vd ",
    patternsExamples: ["ABC-{số}", "sao-mai/{tên}#{số}", "https://ghes.example/sao-mai/{tên}/issues/{số}"],
    patternsAfter: ". Không phải regex: dấu . ? * ( là ký tự thường. Khớp một mẫu là đủ.",
  },
  rowTitle: (k: number, name: string) => (name === "" ? `Dự án ${k}` : `Dự án ${k} · ${name}`),
  removeRow: "Xoá dự án",
  removeRowLabel: (k: number, name: string) => (name === "" ? `Xoá dự án ${k}` : `Xoá dự án ${k} (${name})`),
  label: {
    project: "Tên dự án",
    kind: "Kiểu log",
    defaultTicket: "Ticket log mặc định",
    workTypes: "Ticket theo loại việc",
    workTypeCol: "Loại việc",
    ticketCol: "Ticket",
    signals: "Dấu hiệu nhận diện",
    prefixes: "Tiền tố Jira",
    repos: "Repo",
    keywords: "Từ khoá",
    patterns: "Mẫu tham chiếu",
  },
  kindA: { strong: "A", rest: " — log trên chính ticket đang làm" },
  kindB: { strong: "B", rest: " — log vào ticket cố định của dự án" },
  workTypeLabel: (j: number) => `Loại việc ${j}`,
  workTypeTicketLabel: (j: number) => `Ticket của loại việc ${j}`,
  removeWorkTypeLabel: (j: number) => `Xoá loại việc ${j}`,
  hint: {
    defaultTicket: "Bắt buộc với kiểu B, tuỳ chọn với kiểu A. Vd SMLOG-1.",
    workTypes: "Loại việc (vd dev, họp) và ticket log riêng cho loại đó. Tối đa 20.",
    signals: "Giúp nhận ra công việc thuộc dự án này. Mỗi dòng một mục, tối đa 20 mục mỗi ô.",
    patterns: "Mỗi dòng một mẫu, ít nhất 1, tối đa 10. Chỗ trống: {số} là dãy chữ số, {tên} là tên gồm chữ, số, dấu . _ - (gõ {so}, {ten} cũng được).",
  },
  patternsRequired: "Bắt buộc",
  addWorkType: "Thêm loại việc",
  noWorkTypes: "Chưa có loại việc nào.",
  workTypesFull: "Đã đủ 20 loại việc.",
  addRow: "Thêm dự án",
  rowsFull: "Đã đủ 50 dự án.",
  empty: "Chưa có dự án nào. Thêm dự án đầu tiên để khai báo cách log work của bạn.",
  dirty: "Có thay đổi chưa lưu",
  discard: "Huỷ thay đổi",
  save: "Lưu",
  saving: "Đang lưu…",
  saved: (v: number) => `Đã lưu phiên bản ${v}.`,
  unchanged: (v: number) => `Không có thay đổi, vẫn là phiên bản ${v}.`,
  issues: (n: number) => `Có ${n} lỗi, chưa lưu.`,
  firstError: "Tới lỗi đầu tiên",
  conflict: {
    title: "Bộ rule vừa được lưu ở nơi khác",
    body: (v: number, at: string) =>
      `Bản trên app là phiên bản ${v}, lưu lúc ${at} (giờ VN). Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.`,
    bodyNoVersion: "Bộ rule trên app hiện chưa có phiên bản nào. Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.",
    reload: "Tải bản mới nhất",
  },
  saveError: {
    app_error: "Không lưu được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
    reload_failed: "Không tải được bản mới nhất. Kiểm tra app còn chạy rồi thử lại.",
  },
  loading: "Đang tải bộ rule…",
  loadErrorTitle: "Không tải được bộ rule",
  loadErrorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  linePrefix: (k: number) => `Dòng ${k}: `,
} as const;

/** Câu lỗi theo mã (mục "Copy chính xác"); `required`, `too_long`, `too_many` đổi theo ô ở `rules-logic.ts`. */
export const codeCopy: Readonly<Record<string, string>> = {
  invalid_text: "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.",
  invalid_ticket: "Ticket không đúng dạng khoá Jira, vd ABC-123.",
  invalid_prefix: "Tiền tố bắt đầu bằng chữ cái, chỉ gồm chữ, số và _, tối đa 50 ký tự, vd ABC.",
  has_whitespace: "Repo không được có khoảng trắng.",
  duplicate_project: "Trùng tên với một dự án phía trên.",
  duplicate_work_type: "Trùng với một loại việc phía trên của dự án này.",
  log_ticket_required: "Dự án kiểu B cần ticket log mặc định.",
  patterns_required: "Cần ít nhất một mẫu tham chiếu.",
  pattern_whitespace: "Mẫu không được có khoảng trắng.",
  pattern_unknown_placeholder: "Chỉ dùng chỗ trống {số} hoặc {tên}, dấu { } phải đủ cặp.",
  pattern_no_placeholder: "Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.",
  pattern_adjacent_placeholders: "Hai chỗ trống không được đứng liền nhau.",
  pattern_no_literal: "Mẫu cần có ký tự cố định ngoài chỗ trống, vd ABC-{số}.",
};

export const unknownCodeCopy = "Giá trị không hợp lệ.";
export const requiredCopy = { project: "Nhập tên dự án.", workType: "Nhập loại việc.", ticket: "Nhập ticket cho loại việc này.", other: "Không được để trống." } as const;
export const tooLongCopy = (n: number) => `Dài quá ${n} ký tự.`;
export const tooManyCopy = { rows: "Tối đa 50 dự án.", workTypes: "Tối đa 20 loại việc.", signals: "Tối đa 20 dòng.", patterns: "Tối đa 10 mẫu." } as const;

/** Copy 094 (spec 094, mục UI, "Copy chính xác", nguyên văn): thanh chọn bộ, instruction, hộp thoại bộ, không tìm thấy, bộ bị xoá khi lưu. */
export const setCopy = {
  bar: {
    label: "Bộ rule",
    optionActive: (name: string) => `${name} (đang dùng)`,
    optionDeleted: (name: string) => `${name} (đã xoá)`,
    activeBadge: "Đang dùng",
    activate: "Dùng bộ này",
    activating: "Đang đặt…",
    newSet: "Bộ mới",
    rename: "Đổi tên",
    delete: "Xoá bộ",
    viewingActive: "Bộ đang dùng là bộ Worklog Assistant dùng để soạn nháp log work.",
    viewingOther: (active: string) => `Bộ này chưa được dùng. Bộ đang dùng: ${active}.`,
    deleteHint: "Không xoá được bộ đang dùng khi còn bộ khác: dùng bộ khác trước rồi xoá.",
    full: (max: number) => `Đã đủ ${max} bộ rule.`,
  },
  instruction: {
    label: "Instruction",
    hint: "Viết bằng lời những gì bảng dự án chưa nói hết: format comment, cách chọn ticket, cách tính giờ, các ngoại lệ. Instruction thuộc phiên bản bộ rule như bảng dự án. Tối đa 4000 ký tự.",
  },
  dialog: {
    cancel: "Huỷ",
    nameLabel: "Tên bộ rule",
    nameHint: "Tối đa 100 ký tự, không trùng tên bộ khác.",
    suggestedName: (n: number) => `Bộ rule ${n}`,
    new: {
      title: "Tạo bộ rule mới",
      body: "Bộ mới trống: chưa có dự án, chưa có instruction. Bộ đang dùng không đổi.",
      dirtyWarning: (viewing: string) => `Thay đổi chưa lưu ở bộ “${viewing}” sẽ mất khi mở bộ mới.`,
      confirm: "Tạo",
      pending: "Đang tạo…",
    },
    rename: { title: "Đổi tên bộ rule", body: "Đổi tên không tạo phiên bản mới.", confirm: "Lưu", pending: "Đang lưu…" },
    delete: {
      title: (name: string) => `Xoá bộ “${name}”?`,
      body: "Bộ này sẽ biến mất khỏi danh sách và không khôi phục được trên app.",
      onlySet: " Đây là bộ duy nhất: xoá xong trang về trạng thái chưa có bộ rule.",
      dirtyWarning: "Thay đổi chưa lưu trên trang này cũng sẽ mất.",
      confirm: "Xoá bộ",
      pending: "Đang xoá…",
    },
    discard: {
      title: "Bỏ thay đổi chưa lưu?",
      body: (viewing: string, picked: string) => `Bộ “${viewing}” có thay đổi chưa lưu. Mở bộ “${picked}” sẽ bỏ các thay đổi đó.`,
      confirm: "Bỏ thay đổi",
    },
  },
  nameError: {
    required: "Nhập tên bộ rule.",
    too_long: "Dài quá 100 ký tự.",
    invalid_text: "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.",
    duplicate_name: "Đã có bộ rule tên này (không phân biệt chữ hoa, chữ thường).",
    unknown: "Tên không hợp lệ.",
  },
  opError: {
    tooMany: (max: number) => `Đã đủ ${max} bộ rule. Xoá bớt một bộ rồi tạo lại.`,
    ruleSetActive: "Bộ này vừa thành bộ đang dùng. Dùng bộ khác trước rồi xoá.",
    notFound: "Bộ rule này không còn: có thể đã bị xoá ở nơi khác.",
    appError: {
      new: "Không tạo được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
      rename: "Không đổi được tên bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
      delete: "Không xoá được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
      activate: "Không đặt được bộ đang dùng. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
    },
  },
  openActive: "Mở bộ đang dùng",
  notFound: { title: "Không tìm thấy bộ rule", body: "Bộ rule này không có hoặc đã bị xoá." },
  gone: {
    title: "Bộ rule này đã bị xoá ở nơi khác",
    body: "Thay đổi ở trang này chưa được lưu và vẫn còn đây để bạn chép lại. Mở bộ đang dùng sẽ bỏ các thay đổi đó.",
  },
} as const;

/** Copy 098 (spec 098, mục UI, "Copy chính xác", nguyên văn): nút cải thiện, hộp thoại xem lại, Notice key, thanh lưu khi bảng sai. */
export const reviewCopy = {
  button: "Cải thiện instruction bằng AI",
  buttonHint: "Viết instruction trước rồi nhờ AI xem lại.",
  title: "Cải thiện instruction bằng AI",
  desc: {
    loading: "AI đang xem instruction và bảng dự án đang có trên trang, kể cả phần chưa lưu.",
    withProposal: "AI chỉ đề xuất, chưa có gì được lưu. “Dùng bản này” đưa đề xuất vào ô Instruction; bấm “Lưu” trên trang mới tạo phiên bản mới.",
    short: "AI chỉ đề xuất, chưa có gì được lưu.",
  },
  waiting: "Đang chờ AI trả lời…",
  waitingHint: "Tối đa 90 giây. Huỷ sẽ dừng lần này, không có gì thay đổi.",
  findingsTitle: (n: number) => `Vấn đề AI thấy (${n})`,
  kind: { missing: "Thiếu", contradiction: "Mâu thuẫn", vague: "Mơ hồ", table_gap: "Bảng ánh xạ" },
  project: (name: string) => `Dự án: ${name}`,
  tableHint: "Gợi ý về bảng ánh xạ để bạn tự sửa ở thẻ dự án trên trang; AI không đổi bảng.",
  findingsEmpty: "AI không nêu vấn đề cụ thể nhưng có đề xuất bản viết lại.",
  current: "Hiện tại",
  currentHint: "Nội dung ô Instruction lúc bấm nút, kể cả phần chưa lưu.",
  proposal: "Đề xuất",
  proposalHint: "Sửa được trước khi dùng.",
  noRewrite: "AI không đề xuất bản viết lại khác.",
  noFindings: "AI không thấy vấn đề nào.",
  use: "Dùng bản này",
  discard: "Bỏ",
  close: "Đóng",
  retry: "Thử lại",
  cancel: "Huỷ",
  error: {
    timeout: "AI chưa trả lời trong 90 giây nên chưa có đề xuất. Thử lại, hoặc rút gọn instruction.",
    rate_limited: "AI đang giới hạn số yêu cầu của key bạn. Đợi ít phút rồi thử lại.",
    unreachable: "Không kết nối được tới AI. Thử lại sau; nếu vẫn lỗi, báo admin.",
    bad_output: "AI trả kết quả không dùng được (sai dạng, hoặc bản viết lại dài quá 4000 ký tự). Thử lại.",
    failed: "Gọi AI không thành công. Thử lại sau; nếu vẫn lỗi, báo admin.",
    aborted: "Lần xem lại bị huỷ giữa chừng, chưa có đề xuất. Thử lại.",
    instruction_empty: "Instruction đang trống nên không có gì để AI xem lại.",
    app_error: "Không gửi được yêu cầu xem lại. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
  },
  notice: {
    key_not_set: {
      title: "Chưa có key AI của bạn",
      body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.",
    },
    key_needs_reentry: { title: "Cần nhập lại key AI", body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi thử lại." },
    /** 115 UI-2: admin tắt key chung cho Worklog Assistant, người dùng chưa có key riêng. */
    shared_key_off: {
      title: "Key chung không dùng cho Worklog Assistant",
      body: "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.",
    },
    key_rejected: {
      title: "AI từ chối key của bạn",
      body: "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi thử lại.",
    },
    access_denied: {
      title: "Key AI của bạn không có quyền gọi model",
      body: "LiteLLM nhận key nhưng không cho gọi model đã chọn. Kiểm tra model ở trang Key AI, hoặc hỏi người quản lý LiteLLM về quyền của key.",
    },
    base_url_not_set: { title: "AI chưa được cài cho app", body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dùng được AI. Báo admin." },
    base_url_needs_reentry: { title: "Cài đặt AI của app cần làm lại", body: "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dùng được AI. Báo admin." },
  },
  keyLink: "Mở trang Key AI",
  dirtyWarning: "Thay đổi chưa lưu trên trang sẽ mất khi mở trang Key AI.",
  blocked: (n: number) => `Có ${n} lỗi trong bộ rule nên AI chưa xem được. Sửa rồi bấm lại nút cải thiện.`,
} as const;

/** Khối "Ví dụ học từ lần sửa" trên trang bộ rule (spec 099, mục UI, nguyên văn). */
export const examplesCopy = {
  title: "Ví dụ học từ lần sửa",
  count: (n: number) => `${n} ví dụ của bộ này`,
  intro1:
    "Mỗi lần bạn sửa nháp của AI (bằng chat hoặc trên bảng) rồi log lên Jira, tool lưu một ví dụ: câu bạn viết, bản AI soạn và bản đã log. Khi bộ này đang được dùng, AI xem tối đa 10 ví dụ gần nhất còn dùng được của bộ để chọn ticket, viết tham chiếu và description theo cách bạn đã sửa.",
  intro2:
    "Chỉ bạn thấy các ví dụ này; chúng không được share hay copy theo bộ rule. Tool giữ 50 ví dụ gần nhất của bạn (tính mọi bộ), ví dụ cũ hơn tự xoá. Xoá một ví dụ chỉ xoá nó khỏi ví dụ học, không đụng worklog trên Jira.",
  loading: "Đang tải ví dụ…",
  empty: "Chưa có ví dụ nào cho bộ này. Ví dụ xuất hiện sau khi bạn sửa nháp của AI (bằng chat hoặc trên bảng) rồi log lên Jira.",
  errorTitle: "Không tải được ví dụ",
  errorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  full: (max: number) => `Đã đủ ${max} ví dụ. Mỗi ví dụ mới sẽ thay ví dụ cũ nhất của bạn.`,
  listLabel: "Ví dụ học từ lần sửa",
  loggedAt: (time: string) => `Log lúc ${time}`,
  worklogDay: (ddmmyyyy: string) => `Worklog ngày ${ddmmyyyy}`,
  unusable: "Không dùng: bộ rule đã đổi ticket hoặc mẫu tham chiếu",
  youWrote: "Bạn viết",
  caption: (time: string) => `So sánh bản AI soạn và bản đã log, ví dụ log lúc ${time}`,
  column: { logTicket: "Ticket log", workRef: "Tham chiếu", durationMinutes: "Giờ", description: "Description" },
  rowAi: "AI soạn",
  rowLogged: "Đã log",
  blank: "—",
  blankSr: "trống",
  changedSr: " (đã sửa)",
  changed: (labels: readonly string[]) => `Đã sửa: ${labels.join(", ")}`,
  delete: "Xoá",
  deleteLabel: (time: string) => `Xoá ví dụ log lúc ${time}`,
  deleting: "Đang xoá…",
  deleted: (time: string) => `Đã xoá ví dụ log lúc ${time}.`,
  gone: "Ví dụ này đã không còn.",
  deleteError: "Không xoá được ví dụ. Kiểm tra app còn chạy rồi thử lại.",
} as const;

/** Khối "Share bộ rule" và hộp xem trước trên trang bộ rule (spec 100, mục UI, "Copy chính xác", nguyên văn). */
export const shareCopy = {
  sharedLink: "Bộ rule được share",
  title: "Share bộ rule",
  status: {
    none: "Chưa share. Chỉ bạn thấy bộ này.",
    shared: (v: number, name: string, at: string) => `Đang share phiên bản ${v} (tên “${name}”) từ ${at} (giờ VN).`,
    loading: "Đang tải trạng thái share…",
    unknown: "Chưa biết trạng thái share.",
  },
  outdated: {
    version: (v: number) => `Bạn đã lưu phiên bản mới hơn; người khác vẫn thấy phiên bản ${v}.`,
    name: (name: string) => `Bạn đã đổi tên bộ; người khác vẫn thấy tên “${name}”.`,
    both: (v: number, name: string) => `Bạn đã lưu phiên bản mới hơn và đổi tên bộ; người khác vẫn thấy phiên bản ${v}, tên “${name}”.`,
  },
  button: { share: "Share cho mọi member…", update: "Cập nhật bản share…", unshare: "Tắt share", unsharing: "Đang tắt share…", retry: "Thử lại" },
  hint: { noVersion: "Lưu bộ trước khi share.", dirty: "Chỉ phiên bản đã lưu được share. Lưu hoặc huỷ thay đổi trước." },
  note: {
    intro: "Mọi người được dùng Worklog Assistant sẽ thấy và copy được đúng phiên bản bạn xem trước. Ví dụ học, nháp và kết nối Jira của bạn không đi theo.",
    fixed: "Tắt share không thu hồi các bản người khác đã copy.",
  },
  error: {
    load: "Không tải được trạng thái share. Kiểm tra app còn chạy rồi thử lại.",
    unshare: "Không tắt được share. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
    not_found: "Bộ rule này không còn: có thể đã bị xoá ở nơi khác.",
  },
  dialog: {
    title: "Xem trước bản share",
    titleUpdate: "Xem trước bản share mới",
    desc: "Mọi người được dùng Worklog Assistant sẽ thấy và copy được đúng nội dung dưới đây. Phiên bản bạn lưu sau khi share chỉ ra ngoài khi bạn cập nhật bản share.",
    regionLabel: "Nội dung sẽ share",
    loading: "Đang tải bản xem trước…",
    conflictTitle: "Bộ vừa được lưu ở nơi khác",
    conflictBody: "Xem lại bản mới trước khi share. Nội dung dưới đây đã được tải lại.",
    excludedTitle: "Không share",
    excluded: [
      "Ví dụ học từ lần sửa của bộ này",
      "Nháp và lịch sử chat",
      "Worklog đã log lên Jira",
      "Kết nối Jira (token, email)",
      "Key AI của bạn",
      "Các bộ rule khác của bạn",
    ],
    excludedNote: "Tắt share sau này không thu hồi các bản người khác đã copy.",
    confirm: "Share",
    pending: "Đang share…",
    cancel: "Huỷ",
    error: "Không share được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
  },
} as const;

/** Khối "Kiểm ticket trên Jira" trên trang bộ rule (spec 093b, mục UI, "Copy", nguyên văn). */
export const ticketCheckCopy = {
  title: "Kiểm ticket trên Jira",
  button: { run: "Kiểm ticket trên Jira", checking: "Đang kiểm…", rerun: "Kiểm lại" },
  hint: "Lưu trước rồi kiểm.",
  idle: (v: number) => `Chưa kiểm phiên bản ${v}.`,
  idleNoVersion: "Bộ rule này chưa có phiên bản nào.",
  checking: "Đang đọc từng ticket trên Jira, có thể mất tới 30 giây.",
  okCount: (n: number) => `${n} ticket xem được trên Jira.`,
  warnCount: (n: number) => `${n} ticket cần xem lại.`,
  /** 192: nút cạnh câu đã lưu, đưa tới khối này. */
  showWarnings: "Xem ticket",
  uncheckedCount: (n: number) => `${n} ticket chưa kiểm.`,
  stoppedPrefix: "Đã dừng kiểm giữa chừng. ",
  stopped: {
    timeout: "Jira không trả lời kịp.",
    unreachable: "Không kết nối được tới Jira.",
    http: (status: number) => `Jira trả lỗi ${status}.`,
    notJira: "Địa chỉ Jira không trả lời như Jira.",
  },
  empty: "Bộ rule này chưa có ticket nào để kiểm.",
  stale: (v: number) => `Kết quả của phiên bản ${v} đã lưu.`,
  item: {
    not_found: "Không tìm thấy trên Jira hoặc bạn không có quyền xem.",
    forbidden: "Jira từ chối cho bạn xem ticket này.",
    unchecked: "Chưa kiểm được.",
    skipped: "Chưa kiểm: mỗi lần kiểm tối đa 50 ticket.",
  },
  itemsLabel: "Ticket cần xem lại hoặc chưa kiểm",
  where: {
    prefix: "Dùng ở: ",
    defaultPart: "ticket log mặc định",
    workTypePart: (name: string) => `loại việc “${name}”`,
  },
  notChecked: {
    jira_url_not_set: "Chưa kiểm ticket: admin chưa đặt địa chỉ Jira. Bộ rule vẫn đã lưu.",
    not_connected: {
      server: "Chưa kiểm ticket: bạn chưa kết nối Jira (Personal Access Token). Bộ rule vẫn đã lưu.",
      cloud: "Chưa kiểm ticket: bạn chưa kết nối Jira (email và API token). Bộ rule vẫn đã lưu.",
    },
    needs_reentry: "Chưa kiểm ticket: cần nhập lại thông tin đăng nhập Jira. Bộ rule vẫn đã lưu.",
  },
  connectLink: "Mở trang Kết nối Jira",
  settingsLink: "Mở Cài đặt Jira",
  error: {
    app_error: "Không kiểm được lúc này. Kiểm tra app còn chạy rồi bấm Kiểm lại.",
    not_found: "Không kiểm được: bộ rule hoặc phiên bản này không còn trên app. Tải lại trang để xem bản hiện tại.",
  },
  note: {
    intro:
      "Sau mỗi lần lưu có thay đổi, app đọc thử từng ticket log trong bảng (ticket log mặc định và ticket theo loại việc) trên Jira bằng kết nối Jira của bạn, tối đa 50 ticket mỗi lần. Việc lưu không phụ thuộc kết quả này, và kết quả không được lưu lại.",
    fixed: "Xem được chưa chắc log được: quyền log do dự án trên Jira quyết định.",
  },
} as const;
