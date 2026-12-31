/** Số, thời gian và dung lượng của trang Tốc độ (226, mục UI "Định dạng số"). */
const numbers = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
export const numberText = (n: number): string => numbers.format(n);

const minutesAndSeconds = (seconds: number): string => `${Math.floor(seconds / 60)} phút${seconds % 60 === 0 ? "" : ` ${seconds % 60} giây`}`;
/** Thời gian đo: "6,2 giây", từ 60 giây "1 phút 15 giây". */
export function measuredText(ms: number): string {
  const tenths = Math.round(ms / 100) / 10;
  if (ms > 0 && tenths === 0) return "dưới 0,1 giây";
  return tenths < 60 ? `${numberText(tenths)} giây` : minutesAndSeconds(Math.round(ms / 1_000));
}

/** Thời gian chờ: "chưa tới 1 phút", "22 phút", "1 giờ 20 phút". */
export function waitText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "chưa tới 1 phút";
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.floor(minutes / 60)} giờ${minutes % 60 === 0 ? "" : ` ${minutes % 60} phút`}`;
}

/** Chỉ hiện tới phút, nên vượt ngưỡng 15 phút mà chờ 15 phút rưỡi thì ghi "hơn 15 phút". */
export const queueWaitText = (ms: number, over: boolean, limitMinutes: number): string => (over && Math.floor(ms / 60_000) === limitMinutes ? `hơn ${waitText(ms)}` : waitText(ms));

export const GIGABYTE = 1024 ** 3;
export function gbText(bytes: number): string {
  const gb = bytes / GIGABYTE;
  return `${numberText(gb < 100 ? gb : Math.round(gb))} GB`;
}

/** Server xét vượt trên số chưa làm tròn: 5,04% hiện là 5% mà đã vượt ngưỡng 5%, nên ghi "hơn 5%". */
export const percentText = (percent: number, over: boolean, limit: number): string => (over && percent === limit ? `hơn ${limit}%` : `${numberText(percent)}%`);
