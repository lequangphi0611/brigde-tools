import { isSlackChannelId, MAX_SELECTED_CHANNELS } from "../../contexts/catchup/domain/channel-selection.ts";
import { parseGatewayFingerprint, type GatewayFingerprint } from "../../contexts/catchup/domain/gateway-lock.ts";
import { MAX_CALL_NAME, MAX_CALL_NAMES } from "../../contexts/catchup/domain/summary-prompt.ts";
import { MAX_LOOKBACK_DAYS, vnDateWindow, type VnDateWindow } from "../../contexts/catchup/domain/vn-date-window.ts";

/** Đối số của lệnh chấm thử `slack-memo-trial` (172). Thuần. Không có cờ nhận token, domain, key hay base URL. */
export const TRIAL_USAGE = `Cách dùng:
  pnpm -s slack-memo-trial --from <YYYY-MM-DD> --to <YYYY-MM-DD> --channel <ID> [--channel <ID> …] --gateway <8 hex>
                           [--call-name <cách gọi> …] [--lookback <0-90>] [--max-threads <1-1000>] [--max-minutes <1-120>]
  pnpm -s slack-memo-trial --delete

  Chạy trọn hướng B trên một kỳ nghỉ đã qua: đọc Slack (chỉ đọc), AI tóm từng channel, AI gộp memo, code tìm ý bị rơi và tin nhắc tên.
  Ghi ba file để chấm vào <dataDir>/catchup-trial/<giờ UTC>/: memo.md (memo gộp), points.md (danh sách ý), scoring.md (phiếu chấm).
  Màn hình chỉ in mã, số đếm, thời gian và số thứ tự channel (ch1…ch5). File có nội dung Slack: chỉ để trên máy này.
  --from, --to     khoảng ngày nghỉ theo giờ Việt Nam, tối đa 60 ngày
  --channel <ID>   1–5 channel ID (C… hoặc G…); phải nằm trong danh sách channel của token
  --gateway        dấu vân gateway AI đã kiểm là được nhận nội dung Slack (8 hex, trang Cài đặt AI hoặc pnpm -s ai-check)
  --call-name      cách người khác gọi bạn (tối đa ${MAX_CALL_NAMES}, mỗi cách ≤ ${MAX_CALL_NAME} ký tự); tên Slack của bạn tự thêm
  --lookback <n>   số ngày đọc lùi trước --from để bắt thread cũ có trả lời mới (mặc định 30)
  --max-threads    số thread đọc trả lời tối đa mỗi channel (mặc định 200)
  --max-minutes    trần thời gian phần đọc Slack (mặc định 15); mỗi lần gọi AI có hạn riêng 180 giây
  --show-host      khi lệch workspace, in thêm địa chỉ Slack trả về cho token để bạn tự xem (dòng đó có domain: không dán vào chat)
  --delete         xoá cả thư mục <dataDir>/catchup-trial/
  Lệnh hỏi domain Slack được phép và user token (xoxp-…) từ bàn phím; cả hai không hiện chữ. Key AI lấy từ Kho bí mật AI (key của app).
`;

export type TrialArgs =
  | { readonly kind: "help" }
  | { readonly kind: "usage" }
  | { readonly kind: "delete" }
  | {
      readonly kind: "run";
      readonly channels: readonly string[];
      readonly window: VnDateWindow;
      readonly gateway: GatewayFingerprint;
      readonly callNames: readonly string[];
      readonly maxThreads: number;
      readonly maxMinutes: number;
      /** `--show-host`: in host của `auth.test` khi lệch workspace (chỉ cho người chạy xem). */
      readonly showHost: boolean;
    };

function intIn(v: string, min: number, max: number): number | undefined {
  if (!/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}

export function parseTrialArgv(argv: readonly string[]): TrialArgs {
  const all = argv.filter((a) => a !== "--");
  const showHost = all.includes("--show-host");
  if (all.filter((a) => a === "--show-host").length > 1) return { kind: "usage" };
  const args = all.filter((a) => a !== "--show-host");
  if (showHost && args.length === 1 && (args[0] === "--delete" || args[0] === "--help" || args[0] === "-h")) return { kind: "usage" };
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) return { kind: "help" };
  if (args.length === 1 && args[0] === "--delete") return { kind: "delete" };
  const channels: string[] = [];
  const callNames: string[] = [];
  let from: string | undefined;
  let to: string | undefined;
  let gateway: GatewayFingerprint | undefined;
  let lookback = 30;
  let maxThreads = 200;
  let maxMinutes = 15;
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!;
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) return { kind: "usage" };
    i++;
    if (flag !== "--channel" && flag !== "--call-name") {
      if (seen.has(flag)) return { kind: "usage" };
      seen.add(flag);
    }
    if (flag === "--channel") {
      if (!isSlackChannelId(v) || channels.includes(v)) return { kind: "usage" };
      channels.push(v);
    } else if (flag === "--call-name") {
      const name = v.trim();
      if (name === "" || [...name].length > MAX_CALL_NAME || /[\u0000-\u001f\u007f-\u009f]/.test(name) || callNames.length >= MAX_CALL_NAMES) return { kind: "usage" };
      if (!callNames.includes(name)) callNames.push(name);
    } else if (flag === "--gateway") {
      // Người chạy gõ lại dấu vân đang hiện: bỏ khoảng trắng, chấp nhận chữ hoa.
      const fp = parseGatewayFingerprint(v.trim().toLowerCase());
      if (fp === null) return { kind: "usage" };
      gateway = fp;
    } else if (flag === "--from") from = v;
    else if (flag === "--to") to = v;
    else if (flag === "--lookback") {
      const n = intIn(v, 0, MAX_LOOKBACK_DAYS);
      if (n === undefined) return { kind: "usage" };
      lookback = n;
    } else if (flag === "--max-threads") {
      const n = intIn(v, 1, 1000);
      if (n === undefined) return { kind: "usage" };
      maxThreads = n;
    } else if (flag === "--max-minutes") {
      const n = intIn(v, 1, 120);
      if (n === undefined) return { kind: "usage" };
      maxMinutes = n;
    } else return { kind: "usage" };
  }
  if (from === undefined || to === undefined || gateway === undefined || channels.length === 0 || channels.length > MAX_SELECTED_CHANNELS) return { kind: "usage" };
  const w = vnDateWindow(from, to, lookback);
  if (!w.ok) return { kind: "usage" };
  return { kind: "run", channels, window: w.window, gateway, callNames, maxThreads, maxMinutes, showHost };
}
