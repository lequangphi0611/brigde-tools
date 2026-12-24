import { isSlackChannelId, MAX_SELECTED_CHANNELS } from "../../contexts/catchup/domain/channel-selection.ts";
import { MAX_LOOKBACK_DAYS, vnDateWindow, type VnDateWindow } from "../../contexts/catchup/domain/vn-date-window.ts";

export const USAGE = `Cách dùng:
  pnpm -s slack-check --reach
  pnpm -s slack-check --from <YYYY-MM-DD> --to <YYYY-MM-DD> --channel <ID> [--channel <ID> …] [--lookback <0-90>] [--max-threads <1-1000>] [--max-minutes <1-120>]

  Chỉ đọc Slack. Không lưu gì, không ghi file. Màn hình chỉ in mã, số đếm, thời gian, tên scope và số thứ tự channel (ch1…ch5).
  --reach         gọi auth.test không token: đo máy có gọi ra được Slack không (chạy được trong Task Scheduler, không cần bàn phím)
  --from, --to    khoảng ngày nghỉ theo giờ Việt Nam, tối đa 60 ngày
  --channel <ID>  1–5 channel ID (C… hoặc G…, ở mục About của channel); phải nằm trong danh sách channel của token
  --lookback <n>  số ngày đọc lùi trước --from để tìm thread cũ có trả lời mới (mặc định 30)
  --max-threads   số thread đọc trả lời tối đa mỗi channel (mặc định 200)
  --max-minutes   trần thời gian cả lệnh (mặc định 15)
  --show-host     khi lệch workspace, in thêm địa chỉ Slack trả về cho token để bạn tự xem (dòng đó có domain: không dán vào chat)
  Lệnh hỏi domain Slack được phép và user token (xoxp-…) từ bàn phím; cả hai không hiện chữ.
`;

export type SlackCheckArgs =
  | { readonly kind: "help" }
  | { readonly kind: "usage" }
  | { readonly kind: "reach" }
  | {
      readonly kind: "measure";
      readonly channels: readonly string[];
      readonly window: VnDateWindow;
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

export function parseSlackCheckArgv(argv: readonly string[]): SlackCheckArgs {
  const all = argv.filter((a) => a !== "--");
  const showHost = all.includes("--show-host");
  if (all.filter((a) => a === "--show-host").length > 1) return { kind: "usage" };
  const args = all.filter((a) => a !== "--show-host");
  if (showHost && (args.length === 1 && (args[0] === "--reach" || args[0] === "--help" || args[0] === "-h"))) return { kind: "usage" };
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) return { kind: "help" };
  if (args.length === 1 && args[0] === "--reach") return { kind: "reach" };
  const channels: string[] = [];
  let from: string | undefined;
  let to: string | undefined;
  let lookback = 30;
  let maxThreads = 200;
  let maxMinutes = 15;
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!;
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) return { kind: "usage" };
    i++;
    if (flag !== "--channel") {
      if (seen.has(flag)) return { kind: "usage" };
      seen.add(flag);
    }
    if (flag === "--channel") {
      if (!isSlackChannelId(v) || channels.includes(v)) return { kind: "usage" };
      channels.push(v);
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
  if (from === undefined || to === undefined || channels.length === 0 || channels.length > MAX_SELECTED_CHANNELS) return { kind: "usage" };
  const w = vnDateWindow(from, to, lookback);
  if (!w.ok) return { kind: "usage" };
  return { kind: "measure", channels, window: w.window, maxThreads, maxMinutes, showHost };
}

export interface TtyInput {
  isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  setEncoding?(enc: BufferEncoding): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: "data", cb: (chunk: string | Buffer) => void): unknown;
  removeListener(event: "data", cb: (chunk: string | Buffer) => void): unknown;
}

export interface Sink {
  write(chunk: string): void;
}

/**
 * Đọc một dòng ở raw mode, không ghi ký tự nào của giá trị ra output. `null` = Ctrl+C. Chép từ `cli/litellm-check/litellm-check-input.ts`
 * (tool không được import `cli/` gốc), bỏ chế độ hiện chữ.
 */
export function readHiddenLine(stdin: TtyInput, out: Sink, label: string): Promise<string | null> {
  return new Promise((resolve) => {
    let buf = "";
    const finish = (v: string | null) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode?.(false);
      stdin.pause();
      out.write("\n");
      resolve(v);
    };
    const onData = (chunk: string | Buffer) => {
      for (const ch of chunk.toString()) {
        if (ch === "\u0003") return finish(null);
        if (ch === "\r" || ch === "\n") return finish(buf);
        if (ch === "\u007f" || ch === "\b") buf = buf.slice(0, -1);
        else if (ch >= " ") buf += ch;
      }
    };
    out.write(label);
    stdin.setRawMode?.(true);
    stdin.setEncoding?.("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}
