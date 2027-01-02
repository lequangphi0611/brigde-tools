/** Icon nét (stroke theo `currentColor`), trang trí nên luôn `aria-hidden`. Kích thước mặc định theo chỗ dùng phổ biến; CSS của nơi dùng có thể ghi đè. */
interface IconProps {
  readonly size?: number;
  readonly strokeWidth?: number;
}

const base = { fill: "none", stroke: "currentColor", "aria-hidden": true, focusable: false } as const;

export const IconTranslate = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 3.5h6M5.5 2v1.5M3.5 3.5c.4 2.2 1.9 4 4 5" />
    <path d="M7.5 3.5c-.5 2.4-2.3 4.4-4.5 5.5" />
    <path d="M8.5 14l2.5-6 2.5 6M9.3 12h3.4" />
  </svg>
);

export const IconInbox = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 9.5l1.8-5.2a1 1 0 0 1 .95-.8h5.5a1 1 0 0 1 .95.8l1.8 5.2" />
    <path d="M2.5 9.5v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3h-3.2l-.8 1.5h-3l-.8-1.5z" />
  </svg>
);

export const IconExternal = ({ size = 12, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 12 12" strokeWidth={strokeWidth} {...base}>
    <path d="M4.5 2.5h5v5M9.5 2.5l-7 7" />
  </svg>
);

export const IconCheck = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M3 7.5l2.5 2.5L11 4.5" />
  </svg>
);

export const IconSpeed = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M3.25 12.75a6.25 6.25 0 1 1 9.5 0M8 9.25l2.75-3.5" />
  </svg>
);

export const IconData = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 4c0-1.1 2.5-2 5.5-2s5.5.9 5.5 2-2.5 2-5.5 2-5.5-.9-5.5-2zM2.5 4v8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V4M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2" />
  </svg>
);

export const IconWarn = ({ size = 14, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M7 1.75l5.5 10H1.5z" />
    <path d="M7 5.5v3M7 10.25v.25" />
  </svg>
);

const ARROWS = {
  up: "M6 10V2M2.5 5.5L6 2l3.5 3.5",
  down: "M6 2v8M2.5 6.5L6 10l3.5-3.5",
  left: "M10 6H2M5.5 2.5L2 6l3.5 3.5",
  right: "M2 6h8M6.5 2.5L10 6l-3.5 3.5",
} as const;

/** Mũi tên: hướng sẽ cuộn (146), hướng đổi chỗ trong menu ⋯ (162). */
export const IconArrow = ({ direction, size = 12, strokeWidth = 1.5 }: IconProps & { readonly direction: keyof typeof ARROWS }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" strokeWidth={strokeWidth} {...base}>
    <path d={ARROWS[direction]} />
  </svg>
);

/** ↰ về chỗ cha, ↳ xuống chỗ con (157). */
export const IconTurn = ({ to, size = 12, strokeWidth = 1.5 }: IconProps & { readonly to: "parent" | "child" }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" strokeWidth={strokeWidth} {...base}>
    <path d={to === "parent" ? "M9 10V4.5H3M5.5 2L3 4.5 5.5 7" : "M3 2v5.5h6M6.5 5L9 7.5 6.5 10"} />
  </svg>
);

export const IconChevron = ({ size = 12, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 12 12" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 4.5L6 8l3.5-3.5" />
  </svg>
);

export const IconActivity = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M1.5 8h3l2-5 3 10 2-5h3" />
  </svg>
);

export const IconUsage = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.25 13.75h11.5M4.5 13.75V9M8 13.75V3M11.5 13.75V6.5" />
  </svg>
);

export const IconNavFlag = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M3.5 14V2.75M3.5 3h9l-2 3.25 2 3.25h-9" />
  </svg>
);

export const IconBell = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M3.5 11.5h9l-1-1.5V7a3.5 3.5 0 0 0-7 0v3z" />
    <path d="M6.5 13.5a1.5 1.5 0 0 0 3 0" />
  </svg>
);

/** Chấm tròn: "đánh dấu chưa đọc". */
export const IconUnreadDot = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <circle cx="7" cy="7" r="3" />
  </svg>
);

export const IconQueue = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 4h11M2.5 8h11M2.5 12h6" />
  </svg>
);

export const IconList = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M6 4h7.5M6 8h7.5M6 12h7.5" />
    <path d="M2.5 4h.01M2.5 8h.01M2.5 12h.01" strokeLinecap="round" strokeWidth={strokeWidth + 0.75} />
  </svg>
);

export const IconPause = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M5 3v8M9 3v8" />
  </svg>
);

export const IconPlay = ({ size = 14, strokeWidth = 1.75, off = false }: IconProps & { readonly off?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M4.5 3l6 4-6 4z" />
    {off ? <path d="M2.5 11.5l9-9" /> : null}
  </svg>
);

export const IconStop = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
  </svg>
);

export const IconX = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
  </svg>
);

export const IconRetry = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M11.5 7a4.5 4.5 0 1 1-1.4-3.25M11 1.75v2.5H8.5" />
  </svg>
);

export const IconEyeOff = ({ size = 14, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M1.5 7s2-3.5 5.5-3.5S12.5 7 12.5 7s-2 3.5-5.5 3.5S1.5 7 1.5 7z" />
    <circle cx="7" cy="7" r="1.5" />
    <path d="M2 12L12 2" />
  </svg>
);

export const IconPlus = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M8 3v10M3 8h10" />
  </svg>
);

export const IconSearch = ({ size = 14, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <circle cx="6" cy="6" r="3.75" />
    <path d="M8.9 8.9L12 12" />
  </svg>
);

export const IconBack = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M8.5 3L4.5 7l4 4" />
  </svg>
);

export const IconSwap = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 5.5h10l-2.5-2.5M13.5 10.5h-10l2.5 2.5" />
  </svg>
);

export const IconUser = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <circle cx="8" cy="5.5" r="2.5" />
    <path d="M3 13.5c.5-2.4 2.5-3.5 5-3.5s4.5 1.1 5 3.5" />
  </svg>
);

export const IconLogout = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M6.5 2.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3M10 5l3 3-3 3M13 8H6" />
  </svg>
);

export const IconShield = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M8 1.75l5 1.75v4c0 3-2.1 5.1-5 6.25C5.1 12.6 3 10.5 3 7.5v-4z" />
    <path d="M5.75 8l1.6 1.6L10.5 6.5" />
  </svg>
);

export const IconLink = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M6.75 9.25a2.5 2.5 0 0 0 3.5 0l2.5-2.5a2.5 2.5 0 0 0-3.5-3.5l-.75.75" />
    <path d="M9.25 6.75a2.5 2.5 0 0 0-3.5 0l-2.5 2.5a2.5 2.5 0 0 0 3.5 3.5l.75-.75" />
  </svg>
);

export const IconUsers = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <circle cx="6" cy="5.5" r="2.25" />
    <path d="M1.75 13.25c0-2.3 1.9-3.75 4.25-3.75s4.25 1.45 4.25 3.75" />
    <path d="M10.5 3.5a2.25 2.25 0 0 1 0 4.25M11.5 9.6c1.6.35 2.75 1.5 2.75 3.65" />
  </svg>
);

export const IconLock = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <rect x="3.25" y="7" width="9.5" height="6.75" rx="1.25" />
    <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" />
  </svg>
);

export const IconMore = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <circle cx="3.5" cy="8" r="0.9" fill="currentColor" />
    <circle cx="8" cy="8" r="0.9" fill="currentColor" />
    <circle cx="12.5" cy="8" r="0.9" fill="currentColor" />
  </svg>
);

export const IconKey = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <circle cx="5.25" cy="10.75" r="2.75" />
    <path d="M7.2 8.8l5.55-5.55M10.75 5.25l1.5 1.5M12.25 3.75l1.25 1.25" />
  </svg>
);

export const IconClock = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <circle cx="8" cy="8" r="5.75" />
    <path d="M8 4.75V8l2.25 1.5" />
  </svg>
);

export const IconPlug = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M6 2v3M10 2v3M4.25 5h7.5v2.25a3.75 3.75 0 0 1-7.5 0zM8 11v3" />
  </svg>
);

export const IconSliders = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.5 5h6.5M12.5 5h1M2.5 11h1M7 11h6.5" />
    <circle cx="10.75" cy="5" r="1.75" />
    <circle cx="5.25" cy="11" r="1.75" />
  </svg>
);

export const IconCalendar = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  </svg>
);

export const IconChevronLeft = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M8.5 3.5L5 7l3.5 3.5" />
  </svg>
);

export const IconChevronRight = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M5.5 3.5L9 7l-3.5 3.5" />
  </svg>
);

/** Bong bóng chat (095: link "Soạn bằng chat" của trang ngày). */
export const IconChat = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M3.5 3h9a1.5 1.5 0 011.5 1.5v5a1.5 1.5 0 01-1.5 1.5H7l-3 2.5V11h-.5A1.5 1.5 0 012 9.5v-5A1.5 1.5 0 013.5 3z" />
  </svg>
);

/** Máy bay giấy (223: mục "Nhắn tin"). */
export const IconSend = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinejoin="round" {...base}>
    <path d="M14 2L2 6.5l5 2.5 2.5 5zM7 9l7-7" />
  </svg>
);

/** Ngôi sao bốn cánh + dấu cộng nhỏ (098: nút "Cải thiện instruction bằng AI"). */
export const IconSparkle = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinejoin="round" {...base}>
    <path d="M7 2.5c.4 2.6 1.4 3.6 4 4-2.6.4-3.6 1.4-4 4-.4-2.6-1.4-3.6-4-4 2.6-.4 3.6-1.4 4-4z" />
    <path d="M12.5 10.5v3M11 12h3" />
  </svg>
);

/** Ngôi sao năm cánh (106: nút Quan tâm). Nét; nơi dùng tô đặc bằng CSS (`fill: currentColor`) khi đang bật. */
export const IconStar = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinejoin="round" {...base}>
    <path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />
  </svg>
);

/** Ghim ở Inbox (111): đinh ghim nghiêng 45°. Path đầu là thân (nơi dùng tô bằng CSS khi đang ghim), path sau là kim. Khác sao Quan tâm (106). */
export const IconPin = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M9.5 2.5l4 4-1.25.5-2.5 2.5-.25 3-6-6 3-.25 2.5-2.5z" />
    <path d="M6.5 9.5l-4 4" />
  </svg>
);

/** Mặt trời: "Đưa vào Hôm nay"; `off` có gạch chéo: "Bỏ khỏi Hôm nay" (162). */
export const IconSun = ({ size = 16, strokeWidth = 1.5, off = false }: IconProps & { readonly off?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <circle cx="8" cy="8" r="2.75" />
    {off ? (
      <>
        <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5" />
        <path d="M3 13L13 3" />
      </>
    ) : (
      <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
    )}
  </svg>
);

/** Mặt trời mọc: kế hoạch ngày mai; `off` gạch chéo cho "Bỏ khỏi". */
export const IconSunrise = ({ size = 16, strokeWidth = 1.5, off = false }: IconProps & { readonly off?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    {off ? (
      <path d="M1.75 11.5h12.5M4.5 11.5a3.5 3.5 0 0 1 7 0M8 5.5V3.75M2.6 7.2l1.1.8M13.4 7.2l-1.1.8M3.5 14.5L12.5 2.5" />
    ) : (
      <>
        <path d="M1.75 12.5h12.5M4.75 12.5a3.25 3.25 0 0 1 6.5 0" />
        <path d="M8 7V2.5M5.9 4.5L8 2.4l2.1 2.1M2.9 8.1l.9.7M13.1 8.1l-.9.7" />
      </>
    )}
  </svg>
);

export const IconPencil = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinejoin="round" {...base}>
    <path d="M3 13l.6-2.8 7-7a1.27 1.27 0 0 1 1.8 0l.4.4a1.27 1.27 0 0 1 0 1.8l-7 7z" />
    <path d="M9.4 4.4l2.2 2.2" />
  </svg>
);

/** Mũi tên chạm vạch trên: "Lên đầu" (162). */
export const IconArrowTop = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M3.5 2.75h9M8 13.5V6M4.75 9.25L8 6l3.25 3.25" />
  </svg>
);

export const IconTrash = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M2.75 4.5h10.5M6.25 4.5V3.25a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75V4.5" />
    <path d="M4.25 4.5l.55 8a1 1 0 0 0 1 .95h4.4a1 1 0 0 0 1-.95l.55-8M6.75 7v3.75M9.25 7v3.75" />
  </svg>
);

/** Mũi tên đi vào khung: "Chuyển sang…" (162). */
export const IconMoveInto = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} {...base}>
    <path d="M8.5 3h3.25a1.25 1.25 0 0 1 1.25 1.25v7.5A1.25 1.25 0 0 1 11.75 13H8.5M2 8h7.25M6.5 5.25L9.25 8 6.5 10.75" />
  </svg>
);

/** Cờ Quan trọng của một việc (150a). */
export const IconFlag = ({ size = 12, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 12 12" strokeWidth={strokeWidth} strokeLinejoin="round" {...base}>
    <path d="M3 1.75h7L8.25 4.25 10 6.75H3z" fill="currentColor" />
    <path d="M2.5 1v10.5" />
  </svg>
);

/** Thu gọn / mở rộng menu (192). */
export const IconSidebar = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <rect x="2" y="2.75" width="12" height="10.5" rx="2" /><path d="M6.25 2.75v10.5" />
  </svg>
);

/** Mở menu ở cửa sổ hẹp (192). */
export const IconMenu = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
  </svg>
);

/** Bảng sticky (192). */
export const IconBoard = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <rect x="2.25" y="2.25" width="5" height="6" rx="1" /><rect x="2.25" y="10.5" width="5" height="3.25" rx="1" /><rect x="9" y="2.25" width="4.75" height="3.25" rx="1" /><rect x="9" y="7.75" width="4.75" height="6" rx="1" />
  </svg>
);

/** Channel Slack (192). */
export const IconHash = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M6.25 2.5L5 13.5M11 2.5L9.75 13.5M2.75 5.75h10.75M2.25 10.25H13" />
  </svg>
);

/** Memo (192). */
export const IconNote = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M4 2.25h5.5L12.75 5.5v7.25a1 1 0 01-1 1H4a1 1 0 01-1-1V3.25a1 1 0 011-1zM9.25 2.5v3.25h3.25M5.5 8.5h5M5.5 11h3.25" />
  </svg>
);

/** Bộ rule (192). */
export const IconRules = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M2.5 4l1.25 1.25L6 2.75M2.5 11l1.25 1.25L6 9.75M8.5 4.25h5M8.5 11.25h5" />
  </svg>
);

/** Project (192). */
export const IconFolder = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M2.25 4.25a1 1 0 011-1h3l1.5 1.75h5a1 1 0 011 1v5.75a1 1 0 01-1 1h-9.5a1 1 0 01-1-1z" />
  </svg>
);

/** Nhóm "Thiết lập" khi menu thu gọn (192). */
export const IconWrench = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <path d="M13.5 4.5a3.25 3.25 0 01-4.3 3.9l-4.6 4.9a1.3 1.3 0 01-1.9-1.9l4.9-4.6a3.25 3.25 0 013.9-4.3L9.5 4.5l.25 1.75 1.75.25z" />
  </svg>
);

/** Kết nối Slack (192), khác hình Kết nối Jira. */
export const IconBridge = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <circle cx="4.25" cy="8" r="2.25" /><circle cx="11.75" cy="8" r="2.25" /><path d="M6.5 8h3" />
  </svg>
);

/** Cài đặt Slack (192), khác hình Cài đặt Jira. */
export const IconGear = ({ size = 16, strokeWidth = 1.5 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...base}>
    <circle cx="8" cy="8" r="2" /><path d="M8 1.75v2M8 12.25v2M1.75 8h2M12.25 8h2M3.6 3.6L5 5M11 11l1.4 1.4M12.4 3.6L11 5M5 11l-1.4 1.4" />
  </svg>
);

/** Mũi tên quay lại: "Hoàn tác" (201). */
export const IconUndo = ({ size = 14, strokeWidth = 1.75 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 14 14" strokeWidth={strokeWidth} {...base}>
    <path d="M5 2.5L2.25 5.25 5 8M2.5 5.25h5.25a3.25 3.25 0 0 1 0 6.5H5" />
  </svg>
);
